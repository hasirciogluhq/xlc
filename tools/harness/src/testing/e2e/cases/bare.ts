// Kernels of test/e2e/bare: a program for a target without an OS (docs/bare-metal.md), started by
// QEMU's system emulator. A kernel ends the machine with an exit code of its own.
import { join } from "pathe";
import { bad, type E2eCase, ok, single } from "../check";
import { runProgram } from "../env";

interface Kernel {
  /** The program, test/e2e/bare/NAME.xl. */
  name: string;
  target: string;
  /** Extra arguments of xlc. */
  flags: string[];
  /** The emulator and the arguments before the image. */
  qemu: string[];
  /** The exit code of QEMU when every check of the kernel passed. */
  code: number;
  /** What the kernel prints last. */
  last: string;
}

const KERNELS: Kernel[] = [
  {
    name: "x86_64",
    target: "x86_64-unknown-none",
    flags: [],
    // isa-debug-exit: a write of N ends QEMU with N * 2 + 1.
    qemu: ["qemu-system-x86_64", "-device", "isa-debug-exit,iobase=0xf4,iosize=4", "-kernel"],
    code: 33,
    last: "bye",
  },
  {
    name: "aarch64",
    target: "aarch64-unknown-none",
    flags: ["--link-arg", "-Wl,--image-base=0x40080000"],
    // The kernel ends the machine with PSCI, which has no exit code: only its last line tells.
    qemu: ["qemu-system-aarch64", "-M", "virt", "-cpu", "cortex-a76", "-kernel"],
    code: 0,
    last: "bye",
  },
];

function kernelCase(k: Kernel, level: string): E2eCase {
  return single(`bare/${k.name}${level}`, async (env) => {
    const dir = await env.dir(`bare-${k.name}${level}`);
    const image = join(dir, "kernel");
    const b = await env.build([env.src("bare", `${k.name}.xl`), "--target", k.target, ...k.flags, level, "-o", image]);
    if (b.code !== 0) return bad("build", b.output);
    if (!env.has(k.qemu[0]!)) return { kind: "skip", why: `built, not run: no ${k.qemu[0]}` };
    const r = await runProgram([...k.qemu, image, "-display", "none", "-serial", "stdio", "-monitor", "none", "-no-reboot"], {
      timeoutMs: 60_000,
    });
    if (r.code !== k.code) return bad(`exit ${r.code}, want ${k.code}`, r.output);
    return r.output.trimEnd().endsWith(k.last) ? ok() : bad(`the output does not end with \`${k.last}\``, r.output);
  });
}

export const bareCases = (): E2eCase[] => KERNELS.flatMap((k) => [kernelCase(k, "-O0"), kernelCase(k, "-O3")]);
