// --incremental: one object per module, reused while its module and the compiler are the same.
// Each sequence builds one program again and again, so its checks run in order in one case.
import { appendFile, chmod, copyFile, readdir, rm, stat, utimes, writeFile } from "node:fs/promises";
import { basename, join } from "pathe";
import { readBytes, readText, write } from "../../../lib/fs";
import { bad, check, type E2eCase, ok, single, type Verdict } from "../check";
import { type E2eEnv, exec, runProgram } from "../env";

/** Every file below `dir`, full paths. */
async function filesBelow(dir: string): Promise<string[]> {
  const names = await readdir(dir, { recursive: true });
  const all = await Promise.all(
    names.map(async (n) => {
      const p = join(dir, n);
      return (await stat(p)).isFile() ? p : null;
    }),
  );
  return all.filter((p): p is string => p !== null);
}

/** The manifest of an output (`<stem>-<hash>.objects`, src/cache/objects.xl) ends in this. */
const MANIFEST = ".objects";

/** What attribute functions and function macros generated for an output (`<stem>-<hash>.expansions`). */
const EXPANSIONS = ".expansions";

/** The file whose time says when old entries were last looked for. */
const SWEPT = "swept";

/** The objects below `dir`: every file but the manifests, the expansions and the mark of the sweep. */
async function objectsBelow(dir: string): Promise<string[]> {
  return (await filesBelow(dir)).filter((f) => !f.endsWith(MANIFEST) && !f.endsWith(EXPANSIONS) && basename(f) !== SWEPT);
}

const HOUR = 3600 * 1000;
/** Older than the run of a test, and young enough that a hit gives an entry no new time. */
const OLD = new Date(Date.now() - 12 * HOUR);
/** A file written after this was written again by the build. */
const SINCE = new Date(Date.now() - 6 * HOUR);

async function touchOld(dir: string): Promise<void> {
  await Promise.all((await filesBelow(dir)).map((f) => utimes(f, OLD, OLD)));
}

/** The files below `dir` whose name starts with `prefix` and that were written after SINCE. */
async function newer(dir: string, prefix = ""): Promise<string[]> {
  const files = (await objectsBelow(dir)).filter((f) => basename(f).startsWith(prefix));
  const late = await Promise.all(files.map(async (f) => (await stat(f)).mtime > SINCE));
  return files.filter((_, i) => late[i]);
}

/** One program built again and again with its cache. */
class Sequence {
  constructor(
    readonly env: E2eEnv,
    readonly main: string,
    readonly cache: string,
    readonly out: string,
  ) {}

  /**
   * Builds the program with `xlc`, runs it (exit 42) and counts the objects in the cache: the
   * verdict of a failure, or null.
   */
  async build(count: number, xlc = this.env.xlc.path): Promise<Verdict | null> {
    const b = await exec("build", [xlc, this.main, "--incremental", "--cache-dir", this.cache, "-o", this.out]);
    if (b.code !== 0) return bad("build", b.output);
    const r = await runProgram([this.out]);
    if (r.code !== 42) return bad(`exit ${r.code}, want 42`, r.output);
    const files = await objectsBelow(this.cache);
    if (files.length !== count) {
      return bad(`${files.length} objects in the cache, want ${count}`, files.map((f) => basename(f)).join("\n"));
    }
    return null;
  }

  /**
   * The verdict of a manifest that does not name exactly `want` objects, all of them in the
   * cache, or null. One output has one manifest; no scratch object is left behind.
   */
  async manifest(want: number): Promise<Verdict | null> {
    const all = await filesBelow(this.cache);
    const lists = all.filter((f) => f.endsWith(MANIFEST));
    if (lists.length !== 1) return bad(`${lists.length} manifests in the cache, want 1`, all.map((f) => basename(f)).join("\n"));
    if (all.some((f) => f.endsWith(".tmp"))) return bad("a scratch object is left in the cache");
    const names = (await readText(lists[0]!)).split("\n").filter((n) => n.length > 0);
    if (names.length !== want) return bad(`the manifest names ${names.length} objects, want ${want}`, names.join("\n"));
    const present = new Set(all.map((f) => basename(f)));
    const missing = names.filter((n) => !present.has(n));
    return missing.length > 0 ? bad("the manifest names objects the cache does not hold", missing.join("\n")) : null;
  }
}

/**
 * The HIR builder set no module on functions and globals, so the root object held the whole
 * program; and the cache key did not name the compiler build, so an object another build wrote
 * was reused. A copy of the compiler with one more byte is another build.
 */
const modules: E2eCase = {
  key: "incremental/modules",
  async run(env) {
    const inc = await env.dir("inc");
    const src = await env.dir("inc/src");
    await env.dir("inc/src/lib");
    const cache = await env.dir("inc/cache");
    await copyFile(env.src("incremental.xl"), join(src, "incremental.xl"));
    await copyFile(env.src("lib", "counter.xl"), join(src, "lib", "counter.xl"));
    const seq = new Sequence(env, join(src, "incremental.xl"), cache, join(inc, `p${env.exe}`));

    const first = await check("incremental/modules", async () => (await seq.build(2)) ?? (await seq.manifest(2)) ?? ok());
    if (!first.ok) return [first];
    // Unchanged: nothing is written again (the objects keep the old time stamp).
    const cold = Buffer.from(await readBytes(seq.out));
    const sameOutput = async (): Promise<boolean> => cold.equals(Buffer.from(await readBytes(seq.out)));
    const reuse = await check("incremental/reuse", async () => {
      await touchOld(cache);
      const v = await seq.build(2);
      if (v) return v;
      if ((await newer(cache)).length > 0) return bad("an object was written again");
      return (await sameOutput()) ? ok() : bad("the program differs from the one of the empty cache");
    });
    // An object changed on disk is not linked: it is generated again under the same name.
    const damaged = await check("incremental/damaged", async () => {
      await touchOld(cache);
      const lib = (await objectsBelow(cache)).find((f) => basename(f).startsWith("lib.counter-"))!;
      const bytes = Buffer.from(await readBytes(lib));
      await writeFile(lib, bytes.subarray(0, bytes.length >> 1));
      await utimes(lib, OLD, OLD);
      const v = (await seq.build(2)) ?? (await seq.manifest(2));
      if (v) return v;
      if ((await newer(cache)).length !== 1) return bad("want one object written again");
      return (await sameOutput()) ? ok() : bad("the program differs from the one of the empty cache");
    });
    // The root changed: its object is new, the library's object is reused. The manifest names the
    // two objects of this build, not the root's old one.
    const rootChange = await check("incremental/root-change", async () => {
      await touchOld(cache);
      await appendFile(seq.main, "// changed\n");
      const v = (await seq.build(3)) ?? (await seq.manifest(2));
      if (v) return v;
      return (await newer(cache, "lib.counter-")).length > 0 ? bad("the library object was written again") : ok();
    });
    // Another build of the compiler writes its own objects.
    const other = await check("incremental/other-compiler", async () => {
      const copy = join(inc, `xlc-other${env.exe}`);
      await copyFile(env.xlc.path, copy);
      await appendFile(copy, "x");
      await chmod(copy, 0o755);
      return (await seq.build(5, copy)) ?? ok();
    });
    return [first, reuse, damaged, rootChange, other];
  },
};

/**
 * A change to a body writes the objects of its module and of the root again, not those of the
 * modules that import it; a change to a declaration writes them too (src/cache/hashes.xl).
 * The first build has no line of its own: a failure of it is reported as `incremental/body`.
 */
const body: E2eCase = {
  key: "incremental/body",
  async run(env) {
    const dir = await env.dir("incbody");
    const src = await env.dir("incbody/src");
    const lib = await env.dir("incbody/src/lib");
    const cache = await env.dir("incbody/cache");
    await copyFile(env.src("inc_body.xl"), join(src, "inc_body.xl"));
    await copyFile(env.src("lib", "body_user.xl"), join(lib, "body_user.xl"));
    await copyFile(env.src("lib", "body_leaf.xl"), join(lib, "body_leaf.xl"));
    const seq = new Sequence(env, join(src, "inc_body.xl"), cache, join(dir, `p${env.exe}`));
    const leaf = join(lib, "body_leaf.xl");

    let firstFailed = false;
    const change = await check("incremental/body-change", async () => {
      const v = await seq.build(3);
      if (v && v.kind === "fail") {
        firstFailed = true;
        return { ...v, id: "incremental/body" };
      }
      await touchOld(cache);
      await write(leaf, (await readText(env.src("lib", "body_leaf.xl"))).replace(/return 41/g, "return 40 + 1"));
      const w = await seq.build(5);
      if (w) return w;
      return (await newer(cache, "lib.body_user-")).length > 0 ? bad("the object of the importer was written again") : ok();
    });
    if (firstFailed) return [change];
    const declaration = await check("incremental/declaration-change", async () => {
      await appendFile(leaf, "\nexport fn extra() -> i32 {\n    return 0\n}\n");
      const v = await seq.build(8);
      if (v) return v;
      return (await newer(cache, "lib.body_user-")).length === 0 ? bad("the object of the importer was not written again") : ok();
    });
    return [change, declaration];
  },
};

/**
 * Gives a file of expansions the sum of its changed entries: 16 hex digits after those of the
 * configuration, FNV-1a with a separator round (docs/units.md "Object cache").
 */
function sumAgain(file: Buffer): void {
  const HEAD = 33;
  const step = (h: bigint, b: number): bigint => BigInt.asUintN(64, (h ^ BigInt(b)) * 1099511628211n);
  let h = 14695981039346656037n;
  for (const b of file.subarray(HEAD)) h = step(h, b);
  file.write(step(h, 0xff).toString(16).padStart(16, "0"), 16, "latin1");
}

/**
 * What attribute functions and function macros generated is kept in the cache and taken by the next
 * build while the module of the function is the same: a kept text changed by hand shows in the
 * program. Once that module changes, the function runs again.
 */
const expansions = single("incremental/expansions", async (env) => {
  const dir = await env.dir("incexpand");
  const src = await env.dir("incexpand/src");
  const lib = await env.dir("incexpand/src/lib");
  const cache = await env.dir("incexpand/cache");
  await copyFile(env.src("inc_expand.xl"), join(src, "inc_expand.xl"));
  await copyFile(env.src("lib", "expand_gen.xl"), join(lib, "expand_gen.xl"));
  const main = join(src, "inc_expand.xl");
  const out = join(dir, `p${env.exe}`);
  const exits = async (want: number): Promise<Verdict | null> => {
    const b = await exec("build", [env.xlc.path, main, "--incremental", "--cache-dir", cache, "-o", out]);
    if (b.code !== 0) return bad("build", b.output);
    const r = await runProgram([out]);
    return r.code === want ? null : bad(`exit ${r.code}, want ${want}`, r.output);
  };
  const first = await exits(42);
  if (first) return first;
  const kept = (await filesBelow(cache)).filter((f) => f.endsWith(EXPANSIONS));
  if (kept.length !== 1) return bad(`${kept.length} files of expansions in the cache, want 1`);
  // Bytes, not text: the lengths in the file are binary.
  const bytes = Buffer.from(await readBytes(kept[0]!));
  const at = bytes.indexOf("i32 = 40");
  if (at < 0) return bad("the generated text is not in the file of expansions");
  bytes.write("i32 = 50", at, "latin1");
  sumAgain(bytes);
  await writeFile(kept[0]!, bytes);
  await appendFile(main, "// changed\n");
  const taken = await exits(52);
  if (taken) return taken;
  await appendFile(join(lib, "expand_gen.xl"), "// changed\n");
  return (await exits(42)) ?? ok();
});

/**
 * One cache for the same sources in two directories, `one` and `two`: the program built second is the
 * one a cache of its own gives, so it holds no path of the first. What puts a path into an object is
 * tried alone. The sources are named in full, but for `-g` from the current directory: the paths are
 * then the same text and only that directory tells the objects apart. An object that holds no path is
 * shared.
 */
const paths: E2eCase = {
  key: "incremental/paths",
  async run(env) {
    const kinds: { id: string; flags: string[]; relative?: boolean; shared?: boolean }[] = [
      { id: "backtrace", flags: ["--contracts", "off"] },
      { id: "contracts", flags: ["--backtrace", "off"] },
      { id: "debug", flags: ["-g", "--backtrace", "off", "--contracts", "off"], relative: true },
      { id: "none", flags: ["--backtrace", "off", "--contracts", "off"], shared: true },
    ];
    const outcomes = [];
    for (const kind of kinds) {
      outcomes.push(
        await check(`incremental/paths-${kind.id}`, async () => {
          const top = await env.dir(`incpaths-${kind.id}`);
          const build = async (place: string, cache: string): Promise<Verdict | Buffer> => {
            const src = await env.dir(`incpaths-${kind.id}/${place}`);
            const lib = await env.dir(`incpaths-${kind.id}/${place}/lib`);
            await copyFile(env.src("inc_paths.xl"), join(src, "inc_paths.xl"));
            await copyFile(env.src("lib", "checked.xl"), join(lib, "checked.xl"));
            const main = kind.relative ? "inc_paths.xl" : join(src, "inc_paths.xl");
            const out = join(src, `p${env.exe}`);
            const b = await env.build([main, ...kind.flags, "--incremental", "--cache-dir", join(top, cache), "-o", out], { cwd: src });
            if (b.code !== 0) return bad("build", b.output);
            const r = await runProgram([out]);
            return r.code === 42 ? Buffer.from(await readBytes(out)) : bad(`exit ${r.code}, want 42`, r.output);
          };
          // The debug map of a Mach-O program names the objects, so the cache has one path in all builds.
          const own = await build("two", "cache");
          if (!Buffer.isBuffer(own)) return own;
          await rm(join(top, "cache"), { recursive: true });
          const first = await build("one", "cache");
          if (!Buffer.isBuffer(first)) return first;
          const before = (await objectsBelow(join(top, "cache"))).length;
          const second = await build("two", "cache");
          if (!Buffer.isBuffer(second)) return second;
          if (!second.equals(own)) return bad("the program differs from the one of a cache of its own");
          const added = (await objectsBelow(join(top, "cache"))).length - before;
          const want = kind.shared ? 0 : before;
          return added === want ? ok() : bad(`the second directory added ${added} objects, want ${want}`);
        }),
      );
    }
    return outcomes;
  },
};

/** A panic runs the cleanups of the functions of every object (unwind_objects.xl). */
const unwind = single("incremental/unwind", async (env) => {
  if (!env.std) return { kind: "skip", why: "no stdlib (XLANG_STD; run through `harness e2e`)" };
  const dir = await env.dir("incunwind");
  const out = join(dir, `p${env.exe}`);
  const std = ["-M", `std=${env.std}`, "--import", "std", "-DfeatureDefaultAllocator=true"];
  const cache = join(dir, "cache");
  const b = await env.build([env.src("unwind_objects.xl"), ...std, "--incremental", "--cache-dir", cache, "-o", out]);
  if (b.code !== 0) return bad("build", b.output);
  const r = await runProgram([out]);
  return r.code === 42 ? ok() : bad(`exit ${r.code}, want 42`, r.output);
});

/** A build for another system keeps its cache in the directory of `--cache-dir`, with nothing beside it. */
const cross = single("incremental/cross", async (env) => {
  for (const target of ["x86_64-pc-windows-msvc", "x86_64-unknown-linux-gnu"]) {
    const dir = await env.dir(`inccross-${target}`);
    const cache = join(dir, "cache");
    const b = await env.build([env.src("exit.xl"), "--incremental", "--cache-dir", cache, "--target", target, "-o", join(dir, "p")]);
    if (b.code !== 0) return bad(`build for ${target}`, b.output);
    const beside = (await readdir(dir)).filter((n) => n !== "cache" && n !== "p");
    if (beside.length > 0) return bad(`${target}: files beside the cache`, beside.join("\n"));
    if ((await objectsBelow(cache)).length === 0) return bad(`${target}: no object in the cache`);
  }
  return ok();
});

export const incrementalCases = (): E2eCase[] => [modules, body, expansions, paths, unwind, cross];
