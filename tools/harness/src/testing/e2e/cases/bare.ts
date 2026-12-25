// Kernels of test/e2e/bare: a program for a target without an OS (docs/bare-metal.md), started by
// QEMU's system emulator. A kernel ends the machine with an exit code of its own.
import { join } from "pathe";
import { bad, type E2eCase, ok, single } from "../check";
import { runProgram } from "../env";

interface Kernel {
  /** The name of the case; the program is test/e2e/bare/NAME.xl without a `source`. */
  name: string;
  source?: string;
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

/** A microcontroller: the program at `flash`, its data in the RAM at 0x20000000. */
const flashAndRam = (flash: string): string[] => ["--link-arg", `-Wl,--image-base=${flash}`, "--link-arg", "-Wl,-Tdata=0x20000000"];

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
  {
    name: "stm32f405",
    source: "cortex_m",
    target: "thumbv7em-none-eabihf",
    flags: ['-Dboard="stm32f405"', ...flashAndRam("0x08000000")],
    qemu: ["qemu-system-arm", "-M", "netduinoplus2", "-semihosting", "-kernel"],
    code: 0,
    last: "bye",
  },
  {
    name: "cortex-m3",
    source: "cortex_m",
    target: "thumbv7m-none-eabi",
    flags: ['-Dboard="mps2"', ...flashAndRam("0")],
    qemu: ["qemu-system-arm", "-M", "mps2-an385", "-semihosting", "-kernel"],
    code: 0,
    last: "bye",
  },
];

/** What a Cortex-M cannot run: the target, the `form` of cortex_m_refused.xl and a part of the message. */
const REFUSED: [string, string, string][] = [
  ["thumbv7em-none-eabihf", "atomic64", "a 64-bit atomic on a Cortex-M"],
  ["thumbv7em-none-eabihf", "double", "an `f64` operation on a Cortex-M"],
  ["thumbv7em-none-eabi", "single", "a float on a Cortex-M without an FPU"],
  ["thumbv7m-none-eabi", "single", "a float on a Cortex-M without an FPU"],
  ["thumbv7m-none-eabi", "syscall", "`syscall` on a target without an OS"],
];

const refusedCase = (): E2eCase =>
  single("bare/cortex-m-refused", async (env) => {
    const dir = await env.dir("bare-cortex-m-refused");
    for (const [target, form, message] of REFUSED) {
      const b = await env.build([env.src("bare", "cortex_m_refused.xl"), "--target", target, `-Dform="${form}"`, "-o", join(dir, form)]);
      if (b.code === 0) return bad(`${form} for ${target}: built, want an error`, b.output);
      if (!b.output.includes("E0714") || !b.output.includes(message)) return bad(`${form} for ${target}: another error`, b.output);
    }
    return ok();
  });

function kernelCase(k: Kernel, level: string): E2eCase {
  return single(`bare/${k.name}${level}`, async (env) => {
    const dir = await env.dir(`bare-${k.name}${level}`);
    const image = join(dir, "kernel");
    const b = await env.build([env.src("bare", `${k.source ?? k.name}.xl`), "--target", k.target, ...k.flags, level, "-o", image]);
    if (b.code !== 0) return bad("build", b.output);
    if (!env.has(k.qemu[0]!)) return { kind: "skip", why: `built, not run: no ${k.qemu[0]}` };
    const r = await runProgram([...k.qemu, image, "-display", "none", "-serial", "stdio", "-monitor", "none", "-no-reboot"], {
      timeoutMs: 60_000,
    });
    if (r.code !== k.code) return bad(`exit ${r.code}, want ${k.code}`, r.output);
    return r.output.trimEnd().endsWith(k.last) ? ok() : bad(`the output does not end with \`${k.last}\``, r.output);
  });
}

export const bareCases = (): E2eCase[] => [...KERNELS.flatMap((k) => [kernelCase(k, "-O0"), kernelCase(k, "-O3")]), refusedCase()];
