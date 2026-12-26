// --incremental with packages: xlc makes the unit of each package in the shared root of the cache and
// takes it from there. Every build names both roots, so the cache of the user is never touched.
import { appendFile, cp, rm, stat, utimes, writeFile } from "node:fs/promises";
import { basename, join } from "pathe";
import { exists, readBytes, readText, write } from "../../../lib/fs";
import { bad, check, type E2eCase, ok, single, type Verdict } from "../check";
import { type E2eEnv, runProgram } from "../env";
import { filesBelow, OLD, SINCE, touchOld } from "./cache";

/** Exits 42: 10 of `dep`, 1 of `pkg`, 31 of the program's own modules. */
const SOURCES = {
  "app/main.xl": `from "pkg" import size, pick, started
from "./lib/part" import part

@entry fn main() -> i32 {
    return started == 1 ? size() + pick(part(), 0) : 1
}
`,
  "app/lib/part.xl": `from "./gen" import twice

export fn part() -> i32 {
    return twice(10) + 11
}
`,
  "app/lib/gen.xl": `export fn twice<T>(x: T) -> T {
    return x + x
}
`,
  "pkg/index.xl": `from "dep" import base
from "./more" import one

export global started: i32 = 0

@init fn start() {
    started += 1
}

export fn size() -> i32 {
    return base() + one()
}

export fn pick<T>(a: T, b: T) -> T {
    return a
}
`,
  "pkg/more.xl": `export fn one() -> i32 {
    return 1
}
`,
  "dep/index.xl": `export fn base() -> i32 {
    return 10
}
`,
} as const;

/** The name of a cache file: `lib.part-KEY-SUM.o` is `lib.part`. */
const nameOf = (file: string): string => basename(file).replace(/-[0-9a-f]{16}[-.].*$/, "");

/** A program with two packages, built again and again with one pair of cache roots. */
class Project {
  readonly shared: string;
  readonly cache: string;
  readonly out: string;

  constructor(
    readonly env: E2eEnv,
    readonly dir: string,
    shared?: string,
  ) {
    this.shared = shared ?? join(dir, "shared");
    this.cache = join(dir, "cache");
    this.out = join(dir, `p${env.exe}`);
  }

  static async create(env: E2eEnv, name: string, shared?: string): Promise<Project> {
    const p = new Project(env, await env.dir(name), shared);
    for (const [file, text] of Object.entries(SOURCES)) {
      await env.dir(join(name, file, ".."));
      await write(p.file(file), text);
    }
    return p;
  }

  file(name: string): string {
    return join(this.dir, name);
  }

  async edit(name: keyof typeof SOURCES, from: string, to: string): Promise<void> {
    const text = await readText(this.file(name));
    if (!text.includes(from)) throw new Error(`${name} has no '${from}'`);
    await write(this.file(name), text.replace(from, to));
  }

  roots(): string[] {
    return ["-M", `pkg=${this.file("pkg")}`, "-M", `dep=${this.file("dep")}`];
  }

  cacheFlags(): string[] {
    return ["--incremental", "--cache-dir", this.cache, "--shared-cache-dir", this.shared];
  }

  /** Builds and runs the program; null when it exits with `want`. */
  async build(want = 42, more: readonly string[] = []): Promise<Verdict | null> {
    const b = await this.env.build([this.file("app/main.xl"), ...this.roots(), ...this.cacheFlags(), ...more, "-o", this.out]);
    if (b.code !== 0) return bad("build", b.output);
    const r = await runProgram([this.out]);
    return r.code === want ? null : bad(`exit ${r.code}, want ${want}`, r.output);
  }

  /** `build`, which writes the cache files of the names `made` and no others: the verdict. */
  async makes(made: string, want = 42, more: readonly string[] = []): Promise<Verdict> {
    await touchOld(this.cache);
    await touchOld(this.shared);
    const v = await this.build(want, more);
    if (v) return v;
    const names: string[] = [];
    for (const f of [...(await this.units()), ...(await filesBelow(this.cache)).filter((f) => /\.(o|obj)$/.test(f))]) {
      if ((await stat(f)).mtime > SINCE) names.push(nameOf(f));
    }
    const got = names.sort().join(" ");
    return got === made ? ok() : bad(`the build made '${got}', want '${made}'`);
  }

  async units(): Promise<string[]> {
    return (await filesBelow(this.shared)).filter((f) => f.endsWith(".xlu"));
  }
}

/** One program after change upon change: what each build makes, and that it is right. */
const changes: E2eCase = {
  key: "ready/changes",
  async run(env) {
    const p = await Project.create(env, "ready");
    const cold = await check("ready/cold", async () => {
      const v = await p.build();
      if (v) return v;
      const names = (await p.units()).map(nameOf).sort().join(" ");
      return names === "dep pkg" ? ok() : bad(`units '${names}', want 'dep pkg'`);
    });
    if (!cold.ok) return [cold];
    const first = Buffer.from(await readBytes(p.out));
    const step = async (id: string, made: string, want = 42, more: string[] = []) => check(`ready/${id}`, () => p.makes(made, want, more));
    const outcomes = [cold];
    outcomes.push(
      await check("ready/warm", async () => {
        const v = await p.makes("");
        if (v.kind !== "ok") return v;
        return first.equals(Buffer.from(await readBytes(p.out))) ? v : bad("the program differs from the one of the empty cache");
      }),
    );
    await p.edit("app/lib/part.xl", "+ 11", "+ 12");
    outcomes.push(await step("body", "lib.part main", 43));
    await p.edit("app/lib/part.xl", "part() -> i32", "part(n: i32) -> i32");
    await p.edit("app/lib/part.xl", "+ 12", "+ n");
    await p.edit("app/main.xl", "part()", "part(11)");
    outcomes.push(await step("signature", "lib.part main"));
    await p.edit("app/lib/gen.xl", "x + x", "x + x + x");
    outcomes.push(await step("generic", "lib.part main", 52));
    await p.edit("app/lib/gen.xl", "x + x + x", "x + x");
    await p.edit("pkg/more.xl", "return 1", "return 2");
    outcomes.push(await step("package", "main pkg units", 43));
    await p.edit("pkg/index.xl", "return a\n", "return b\n");
    outcomes.push(await step("package-generic", "main pkg units", 12));
    await p.edit("pkg/index.xl", "return b\n", "return a\n");
    await p.edit("pkg/more.xl", "return 2", "return 1");
    await p.edit("dep/index.xl", "10", "11");
    outcomes.push(await step("dependency", "dep main pkg units", 43));
    await p.edit("dep/index.xl", "11", "10");
    outcomes.push(await step("back", ""));
    outcomes.push(await step("level", "dep lib.part main pkg units", 42, ["-O2"]));
    outcomes.push(await step("level-again", "", 42, ["-O2"]));
    outcomes.push(
      await check("ready/target", async () => {
        const before = (await p.units()).length;
        const out = join(p.dir, "cross");
        const args = [p.file("app/main.xl"), ...p.roots(), ...p.cacheFlags(), "-o", out, "--target"];
        const targets = ["x86_64-unknown-linux-gnu", "aarch64-unknown-linux-gnu"];
        for (const target of targets) {
          const b = await env.build([...args, target]);
          if (b.code !== 0) return bad(`build for ${target}`, b.output);
        }
        // One of the targets may be the host's.
        const added = (await p.units()).length - before;
        return added === 4 || added === 2 ? ok() : bad(`${added} new units, want two for each other target`);
      }),
    );
    outcomes.push(
      await check("ready/damaged", async () => {
        await touchOld(p.shared);
        for (const f of await p.units()) {
          const bytes = Buffer.from(await readBytes(f));
          await writeFile(f, bytes.subarray(0, bytes.length >> 1));
        }
        return p.makes("dep pkg");
      }),
    );
    // Whoever last looked did so long ago; a unit of an old `pkg` was not used for 40 days.
    outcomes.push(
      await check("ready/old", async () => {
        const units = await p.units();
        const old = new Date(Date.now() - 40 * 24 * 3600 * 1000);
        const v = await p.makes("");
        if (v.kind !== "ok") return v;
        await Promise.all(units.map((f) => utimes(f, old, old)));
        await utimes(join(p.shared, "swept"), old, old);
        const w = await p.build();
        if (w) return w;
        const left = (await p.units()).map(nameOf).sort().join(" ");
        return left === "dep pkg" ? ok() : bad(`units '${left}' are left, want 'dep pkg'`);
      }),
    );
    return outcomes;
  },
};

/** Two projects with one shared root and the same packages: the second makes no unit. */
const shared = single("ready/shared", async (env) => {
  const one = await Project.create(env, "readyshared-one");
  const first = await one.build();
  if (first) return first;
  const two = await Project.create(env, "readyshared-two", one.shared);
  // The packages of the first, the program of the second.
  two.roots = () => one.roots();
  await two.edit("app/lib/part.xl", "+ 11", "+ 12");
  return two.makes("lib.part main units", 43);
});

/** Two builds at once into one empty shared root, and no scratch file left behind. */
const together = single("ready/together", async (env) => {
  const root = join(await env.dir("readytogether"), "shared");
  const one = await Project.create(env, "readytogether-one", root);
  const two = await Project.create(env, "readytogether-two", root);
  two.roots = () => one.roots();
  const results = await Promise.all([one.build(), two.build()]);
  const failed = results.find((v) => v !== null);
  if (failed) return failed;
  const left = (await filesBelow(root)).filter((f) => f.endsWith(".tmp"));
  if (left.length > 0) return bad("scratch files are left", left.join("\n"));
  const names = (await one.units()).map(nameOf).sort().join(" ");
  return names === "dep pkg" ? ok() : bad(`units '${names}', want 'dep pkg'`);
});

/** `--no-cache` wins over `--incremental` and makes neither root. */
const noCache = single("ready/no-cache", async (env) => {
  const p = await Project.create(env, "readynone");
  const v = await p.build(42, ["--no-cache"]);
  if (v) return v;
  return (await exists(p.cache)) || (await exists(p.shared)) ? bad("a cache directory was made") : ok();
});

/**
 * A package named with `--own-root` is compiled module by module, and so is one that imports it: a
 * change to one module leaves the other one alone. So is one that lies in the directory of the program.
 */
const own: E2eCase = {
  key: "ready/own",
  async run(env) {
    const named = await check("ready/own-root", async () => {
      const p = await Project.create(env, "readyown");
      const flags = ["--own-root", "pkg"];
      const v = await p.build(42, flags);
      if (v) return v;
      const names = (await p.units()).map(nameOf).join(" ");
      if (names !== "dep") return bad(`units '${names}', want 'dep'`);
      await p.edit("pkg/more.xl", "return 1", "return 2");
      return p.makes("main pkg.more", 43, flags);
    });
    const below = await check("ready/own-below", async () => {
      const p = await Project.create(env, "readybelow");
      await cp(p.file("pkg"), p.file("app/pkg"), { recursive: true });
      p.roots = () => ["-M", `pkg=${p.file("app/pkg")}`, "-M", `dep=${p.file("dep")}`];
      const v = await p.build();
      if (v) return v;
      const names = (await p.units()).map(nameOf).join(" ");
      return names === "dep" ? ok() : bad(`units '${names}', want 'dep'`);
    });
    return [named, below];
  },
};

/** Packages that import each other are compiled with the program, and so is one that does not compile: its errors are shown. */
const refused: E2eCase = {
  key: "ready/refused",
  async run(env) {
    const cycle = await check("ready/cycle", async () => {
      const p = await Project.create(env, "readycycle");
      await write(p.file("dep/index.xl"), 'from "pkg/more" import one\n\nexport fn base() -> i32 {\n    return 9 + one()\n}\n');
      const v = (await p.build()) ?? (await p.makes(""));
      if (v.kind !== "ok") return v;
      return (await p.units()).length === 0 ? ok() : bad("a unit of a package in a cycle");
    });
    const broken = await check("ready/broken", async () => {
      const p = await Project.create(env, "readybroken");
      await appendFile(p.file("pkg/more.xl"), "\nexport fn bad() -> i32 {\n    return missing\n}\n");
      for (const state of ["cold", "warm"]) {
        const b = await env.build([p.file("app/main.xl"), ...p.roots(), ...p.cacheFlags(), "-o", p.out]);
        const errors = b.output.match(/^error.*$/gm) ?? [];
        if (b.code !== 1 || errors.length !== 1 || !errors[0]!.includes("`missing`")) return bad(`${state}: want one error, for 'missing'`, b.output);
      }
      await write(p.file("pkg/more.xl"), SOURCES["pkg/more.xl"]);
      return (await p.build()) ?? ok();
    });
    return [cycle, broken];
  },
};

/**
 * The stdlib: a copy of it that changes gets a new unit, and a program that registers a function in place of
 * one of the stdlib has it called from the stdlib too, as in a build without the cache.
 */
const stdlib: E2eCase = {
  key: "ready/std",
  async run(env) {
    const std = env.std;
    if (!std) return [await check("ready/std", async () => ({ kind: "skip", why: "no stdlib (XLANG_STD; run through `harness e2e`)" }))];
    const dir = await env.dir("readystd");
    const copy = join(dir, "std");
    await rm(copy, { recursive: true, force: true });
    await cp(std, copy, { recursive: true });
    const main = join(await env.dir("readystd/app"), "main.xl");
    const out = join(dir, `p${env.exe}`);
    const build = async (want: number): Promise<Verdict | null> => {
      const flags = ["-M", `std=${copy}`, "--import", "std", "-DfeatureDefaultAllocator=true"];
      const roots = ["--incremental", "--cache-dir", join(dir, "cache"), "--shared-cache-dir", join(dir, "shared")];
      const b = await env.build([main, ...flags, ...roots, "-o", out]);
      if (b.code !== 0) return bad("build", b.output);
      const r = await runProgram([out]);
      return r.code === want ? null : bad(`exit ${r.code}, want ${want}`, r.output);
    };
    const units = async (): Promise<number> => (await filesBelow(join(dir, "shared"))).filter((f) => f.endsWith(".xlu")).length;
    const changed = await check("ready/std-change", async () => {
      await write(join(copy, "probe.xl"), "export fn probe() -> i32 {\n    return 41\n}\n");
      await write(main, 'from "std/probe" import probe\n\n@entry fn main() -> i32 {\n    return probe()\n}\n');
      const v = await build(41);
      if (v) return v;
      await write(join(copy, "probe.xl"), "export fn probe() -> i32 {\n    return 42\n}\n");
      const w = await build(42);
      if (w) return w;
      // The module is not one the index reaches: it is compiled with the program, or the unit was made again.
      return (await units()) === 2 ? ok() : bad(`${await units()} units, want one for each state of the stdlib`);
    });
    const registers = await check("ready/registers", async () => {
      await write(
        main,
        `from "std" import String
from "std/sys" import sysExit

register(panic) fn panic(message: *u8) -> never {
    sysExit(42)
}

@entry fn main() -> i32 {
    local s = String("ab")
    return s.at(77) as i32
}
`,
      );
      return (await build(42)) ?? (await build(42)) ?? ok();
    });
    return [changed, registers];
  },
};

export const readyCases = (): E2eCase[] => [changes, shared, together, noCache, own, refused, stdlib];
