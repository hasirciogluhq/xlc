// An object file for every target, whatever the host is; `-o -` to stdout; `--dump-layout`.
import { join } from "pathe";
import { exists, size } from "../../../lib/fs";
import { bad, type E2eCase, ok, single, skipCase, tail } from "../check";
import { type E2eEnv, exec } from "../env";

export const OBJECT_TARGETS = [
  "aarch64-apple-darwin",
  "aarch64-unknown-linux-gnu",
  "aarch64-unknown",
  "armv7-unknown-linux-gnueabihf",
  "armv7-unknown",
  "thumbv7-unknown-linux-gnueabihf",
  "aarch64-pc-windows-msvc",
  "aarch64-windows",
  "x86_64-apple-darwin",
  "x86_64-unknown-linux-gnu",
  "x86_64-unknown",
  "x86_64-pc-windows-msvc",
  "i686-unknown-linux-gnu",
  "i686-unknown",
  "i686-pc-windows-msvc",
] as const;

/** object.xl as an object of `target` in `dir`; its path, or the build output when it failed. */
async function objectOf(env: E2eEnv, dir: string, target: string): Promise<{ obj: string; output?: string }> {
  const obj = join(dir, `t-${target}.o`);
  const b = await env.build([env.src("object.xl"), "--emit=obj", "--target", target, "-o", obj]);
  return b.code === 0 && (await size(obj)) > 0 ? { obj } : { obj, output: b.output };
}

/**
 * A malformed object fails here: llvm-readobj (any format) must read its symbols without an
 * error, and on macOS the system nm a Mach-O one (the GNU nm of Linux and Windows reads no
 * Mach-O).
 */
function objectCase(target: string): E2eCase {
  return single(`object-${target}`, async (env) => {
    const dir = await env.dir(`object-${target}`);
    const { obj, output } = await objectOf(env, dir, target);
    if (output !== undefined) return bad("no object file", output);
    if (env.has("llvm-readobj")) {
      const r = await exec("inspect", ["llvm-readobj", "--symbols", obj]);
      if (r.code !== 0) return bad("malformed object", tail(r.output, 3));
    }
    if (env.os === "macos" && target.endsWith("-apple-darwin")) {
      const r = await exec("inspect", ["nm", obj]);
      if (r.code !== 0) return bad("nm rejects it", tail(r.output, 3));
    }
    return ok();
  });
}

/** `llvm-readobj ARGS FILE`, stdout and stderr. */
async function readobj(args: string[], file: string): Promise<string> {
  return (await exec("inspect", ["llvm-readobj", ...args, file])).output;
}

/** The COFF object must read back as ARM64 with its data relocation. */
const coffArm = single("coff-readobj", async (env) => {
  const dir = await env.dir("coff-readobj");
  const { obj } = await objectOf(env, dir, "aarch64-pc-windows-msvc");
  const good =
    (await readobj(["--file-headers", "-r"], obj)).includes("IMAGE_FILE_MACHINE_ARM64") &&
    (await readobj(["-r"], obj)).includes("IMAGE_REL_ARM64_ADDR64 ::answer");
  return good ? ok() : bad("not an ARM64 COFF object with the ADDR64 relocation of answer");
});

/**
 * The x86 COFF objects read back with their machine and the data relocation of `::answer` (AMD64
 * ADDR64, I386 DIR32); the i386 symbols carry the cdecl `_` prefix.
 */
const coffX86 = single("coff-readobj/x86", async (env) => {
  const dir = await env.dir("coff-readobj-x86");
  const [x64, x86] = await Promise.all([objectOf(env, dir, "x86_64-pc-windows-msvc"), objectOf(env, dir, "i686-pc-windows-msvc")]);
  const good =
    (await readobj(["--file-headers", "-r"], x64.obj)).includes("IMAGE_FILE_MACHINE_AMD64") &&
    (await readobj(["-r"], x64.obj)).includes("IMAGE_REL_AMD64_ADDR64 ::answer") &&
    (await readobj(["--file-headers"], x86.obj)).includes("IMAGE_FILE_MACHINE_I386") &&
    (await readobj(["-r"], x86.obj)).includes("IMAGE_REL_I386_DIR32 _::answer");
  return good ? ok() : bad("the x86 COFF objects lack the machine, the ADDR64/DIR32 relocation of answer, or the _ prefix");
});

/** Section 3. */
export function objectCases(env: E2eEnv): E2eCase[] {
  const cases = OBJECT_TARGETS.map(objectCase);
  if (env.has("llvm-readobj")) cases.push(coffArm, coffX86);
  else cases.push(skipCase("coff-readobj", "no llvm-readobj"));
  return cases;
}

/** `-o -` streams every text and binary output to stdout instead of creating a file named `-`. */
function stdoutCase(emit: string, want: string): E2eCase {
  return single(`stdout-${emit}`, async (env) => {
    const dir = await env.dir(`stdout-${emit}`);
    const r = await env.build([env.src("object.xl"), `--emit=${emit}`, "-o", "-"], { cwd: dir });
    if (await exists(join(dir, "-"))) return bad("wrote a file named '-'");
    if (!r.output.includes(want)) return bad("no output", r.output.slice(0, 400));
    return ok();
  });
}

/** Without a type name `--dump-layout` prints every non-generic struct and class of the root module. */
const dumpLayout = single("dump-layout", async (env) => {
  const r = await env.build([env.src("layout_queries.xl"), "--dump-layout"]);
  if (r.code !== 0) return bad("failed", r.output);
  if (!/^type Pair size=16 align=8 /m.test(r.output)) return bad("no layout of Pair", r.output);
  return ok();
});

/** Sections 4 and 5. */
export const outputCases = (): E2eCase[] => [stdoutCase("header", "XLANG_OBJECT_H"), stdoutCase("obj", "answer"), dumpLayout];
