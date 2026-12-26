// Units: `--emit=unit` of a module root, a program built with `--unit`, `--previous`, and one module under two names.
import { cp } from "node:fs/promises";
import { join, relative } from "pathe";
import { readBytes, readText, write } from "../../../lib/fs";
import { step } from "../../../lib/metrics";
import { bad, type E2eCase, ok, single } from "../check";
import { runProgram } from "../env";

/**
 * unit_main.xl reads test/e2e/unitlib from its unit and links the unit's objects (the library's
 * hook, a generic instance made by the program, a method and an interface call; exit 0). A unit
 * built with other defines is refused.
 */
const unit = single("unit", async (env) => {
  const dir = await env.dir("unit");
  const xlu = join(dir, "unitlib.xlu");
  const lib = await env.build(["--emit=unit", "unitlib", "--module-root", `unitlib=${env.src("unitlib")}`, "-o", xlu]);
  if (lib.code !== 0) return bad("build", lib.output);
  const main = join(dir, `main${env.exe}`);
  const b = await env.build([env.src("unit_main.xl"), "--unit", `unitlib=${xlu}`, "-o", main]);
  if (b.code !== 0) return bad("build", b.output);
  const r = await runProgram([main]);
  if (r.code !== 0) return bad(`exit ${r.code}, want 0`, r.output);
  // With the cache: the program's own object and the part of the unit it reaches, made and then found.
  for (const state of ["cold", "warm"]) {
    const kept = join(dir, `kept${env.exe}`);
    const cache = ["--incremental", "--cache-dir", join(dir, "cache"), "--shared-cache-dir", join(dir, "shared")];
    const i = await env.build([env.src("unit_main.xl"), "--unit", `unitlib=${xlu}`, ...cache, "-o", kept]);
    if (i.code !== 0) return bad(`${state} build`, i.output);
    const k = await runProgram([kept]);
    if (k.code !== 0) return bad(`${state} build: exit ${k.code}, want 0`, k.output);
  }
  const other = await env.build([env.src("unit_main.xl"), "--unit", `unitlib=${xlu}`, "-DunitOther=1", "-o", join(dir, `other${env.exe}`)]);
  if (other.code === 0) return bad("a unit of another configuration was accepted");
  if (!other.output.includes("another configuration")) return bad("no configuration error", other.output);
  return ok();
});

/**
 * After a change to one module of a copy of unitlib, a unit built with the old unit as
 * `--previous` is the same file as one built without it. The change is to the body of `twice`,
 * so the compile-time result `CUBE2` the old unit holds must not be taken.
 */
const unitPrevious = single("unit-previous", async (env) => {
  const dir = await env.dir("unit-previous");
  const lib = join(dir, "lib");
  await cp(env.src("unitlib"), lib, { recursive: true });
  const root = ["--emit=unit", "unitlib", "--module-root", `unitlib=${lib}`];
  const old = await env.build([...root, "-o", join(dir, "old.xlu")]);
  if (old.code !== 0) return bad("build", old.output);
  const part = await readText(env.src("unitlib", "part.xl"));
  const changed = part.replace(/return x \* 2/g, "return x + x + 1");
  await write(join(lib, "part.xl"), `${changed}\nexport fn unitExtra() -> i32 { return 1 }\n`);
  const fresh = await env.build([...root, "-o", join(dir, "fresh.xlu")]);
  if (fresh.code !== 0) return bad("build", fresh.output);
  const next = await env.build([...root, "--previous", join(dir, "old.xlu"), "-o", join(dir, "new.xlu")]);
  if (next.code !== 0) return bad("build", next.output);
  const same = await step("compare", async () => {
    const [a, b] = await Promise.all([readBytes(join(dir, "fresh.xlu")), readBytes(join(dir, "new.xlu"))]);
    return Buffer.from(a).equals(Buffer.from(b));
  });
  return same ? ok() : bad("differs from a unit built without --previous");
});

/**
 * The same sources in another directory: the objects of the old unit hold the paths of the first one,
 * so none may be taken. The unit is the same file as one built without `--previous`.
 */
const unitMoved = single("unit-previous-moved", async (env) => {
  const dir = await env.dir("unit-previous-moved");
  const build = async (place: string, out: string, more: string[] = []) => {
    const lib = join(dir, place);
    await cp(env.src("unitlib"), lib, { recursive: true });
    return env.build(["--emit=unit", "unitlib", "--module-root", `unitlib=${lib}`, ...more, "-o", join(dir, out)]);
  };
  const old = await build("one", "old.xlu");
  if (old.code !== 0) return bad("build", old.output);
  const fresh = await build("two", "fresh.xlu");
  if (fresh.code !== 0) return bad("build", fresh.output);
  const next = await build("two", "new.xlu", ["--previous", join(dir, "old.xlu")]);
  if (next.code !== 0) return bad("build", next.output);
  const [a, b] = await Promise.all([readBytes(join(dir, "fresh.xlu")), readBytes(join(dir, "new.xlu"))]);
  return Buffer.from(a).equals(Buffer.from(b)) ? ok() : bad("differs from a unit built without --previous");
});

/** A module imported by a relative path and through a module root, one named in full, one from the current directory. */
const oneModule = single("one-module", async (env) => {
  const exe = join(await env.dir("one-module"), `main${env.exe}`);
  const root = relative(process.cwd(), env.src("onemod"));
  const b = await env.build([env.src("one_module.xl"), "--module-root", `example.com/one=${root}`, "-o", exe]);
  if (b.code !== 0) return bad("build", b.output);
  const r = await runProgram([exe]);
  return r.code === 0 ? ok() : bad(`exit ${r.code}, want 0`, r.output);
});

export const unitCases = (): E2eCase[] => [unit, unitPrevious, unitMoved, oneModule];
