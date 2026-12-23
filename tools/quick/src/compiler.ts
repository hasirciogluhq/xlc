// The compilers a check names, built on first use by the harness and kept in .mcp/build/xlc.
//
//   current            the tree as it is now, built by the released xlc
//   released           the release tools/harness/toolchain.json pins
//   rc.17, 1.0.0-rc.17 a release
//   ref:GITREF         the src of a commit, tag or branch
//   PATH               a compiler on disk
//
// `@2` after current or ref:X builds it once more by itself, so that the compiler also runs the
// code it generates.
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, utimesSync } from "node:fs";
import { dirname, join, resolve } from "pathe";
import { Toolchain } from "../../harness/src/toolchain";
import { dirs, harnessMain, root } from "./paths";
import { CheckError, type JobContext, type Ran } from "./worker";

export interface Compiler {
  spec: string;
  path: string;
  /** The version and what it was built from. */
  what: string;
  /** For a reader of a bench: the release, or the branch, the commit and the local changes. */
  source: string;
}

export const HOST_X64 = "x86_64-apple-darwin";
const KEEP_COMPILERS = 12;
const toolchain = new Toolchain();

/** The flags that give a program the stdlib. */
export const stdFlags = (ctx: JobContext): Promise<string[]> => ctx.lock("cache", () => toolchain.stdFlags());

export function harness(ctx: JobContext, args: readonly string[], o: Parameters<JobContext["exec"]>[1] = {}): Promise<Ran> {
  return ctx.exec([process.execPath, harnessMain, ...args], { cwd: root, label: `harness ${args[0]}`, ...o, env: { NO_COLOR: "1", ...o.env } });
}

const tail = (r: Ran, n = 4000) => `${r.stdout}${r.stderr}`.trim().slice(-n);

/** The hash of what `current` is built from. */
async function treeHash(): Promise<string> {
  const h = new Bun.CryptoHasher("sha256");
  const files = [...new Bun.Glob("src/**/*").scanSync({ cwd: root, onlyFiles: true }), "tools/harness/toolchain.json"].sort();
  for (const f of files) {
    const file = Bun.file(join(root, f));
    // A file that goes away while we read makes another tree; the hash after the build shows it.
    h.update(`${f}\0`).update(await file.bytes().catch(() => new Uint8Array())).update("\0");
  }
  for (const v of ["HARNESS_XLC", "HARNESS_XLC_VERSION", "HARNESS_STD", "HARNESS_STD_TAG"]) h.update(`${v}=${Bun.env[v] ?? ""}\0`);
  return h.digest("hex");
}

/**
 * The compiler of `key`, made by `make` when it is not kept. It is written to a folder of its own
 * and moved in whole, under the `cache` lock.
 */
async function cached(ctx: JobContext, key: string, make: (out: string) => Promise<void>): Promise<string> {
  const dir = join(dirs.compilers, key);
  const bin = join(dir, "xlc");
  if (!existsSync(bin)) {
    const tmp = join(dirs.compilers, `.tmp-${ctx.job.id}`);
    rmSync(tmp, { recursive: true, force: true });
    mkdirSync(tmp, { recursive: true });
    try {
      await make(join(tmp, "xlc"));
      rmSync(dir, { recursive: true, force: true });
      renameSync(tmp, dir);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
    prune(dir);
  }
  utimesSync(dir, new Date(), new Date());
  return bin;
}

/** Drops the compilers used longest ago, never one used in the last hour. */
function prune(keep: string): void {
  const all = readdirSync(dirs.compilers).filter((d) => !d.startsWith(".")).map((d) => join(dirs.compilers, d));
  const old = all.map((d) => ({ d, at: statSync(d).mtimeMs })).sort((a, b) => b.at - a.at).slice(KEEP_COMPILERS);
  for (const { d, at } of old) if (d !== keep && Date.now() - at > 3_600_000) rmSync(d, { recursive: true, force: true });
}

const built = (r: Ran, what: string) => {
  if (r.verdict !== "exit" || r.code !== 0) throw new CheckError(`${what} does not build\n${tail(r)}`);
};

async function buildCurrent(ctx: JobContext, stage: number, target?: string): Promise<{ bin: string; hash: string }> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const hash = await treeHash();
    const key = `cur-${hash.slice(0, 16)}-s${stage}${target ? `-${target}` : ""}`;
    let changed = false;
    const by = stage > 1 && !existsSync(join(dirs.compilers, key, "xlc")) ? (await buildCurrent(ctx, stage - 1)).bin : undefined;
    try {
      const bin = await cached(ctx, key, async (out) => {
        const r = await harness(ctx, ["build", "-o", out, ...(by ? ["--xlc", by] : []), ...(target ? ["--", "--target", target] : [])]);
        // The sources may change under the build; its result then belongs to no hash.
        changed = (await treeHash()) !== hash;
        if (changed) throw new CheckError("src changed during the build");
        built(r, "src");
      });
      return { bin, hash };
    } catch (e) {
      if (!changed) throw e;
      ctx.log("src changed during the build: again");
    }
  }
  throw new CheckError("src kept changing during three builds");
}

async function git(ctx: JobContext, ...args: string[]): Promise<string> {
  const r = await ctx.exec(["git", "-C", root, ...args], { quiet: true });
  if (r.code !== 0) throw new CheckError(`git ${args.join(" ")}: ${tail(r)}`);
  return r.stdout.trim();
}

/** A release, fetched by the harness. */
async function release(ctx: JobContext, version: string): Promise<string> {
  const r = await harness(ctx, ["xlc"], { env: { HARNESS_XLC: undefined, HARNESS_XLC_VERSION: version } });
  if (r.code !== 0) throw new CheckError(`no release ${version}\n${tail(r)}`);
  return r.stdout.trim().split("\n").pop()!;
}

async function buildRef(ctx: JobContext, ref: string, stage: number, target?: string): Promise<{ bin: string; commit: string }> {
  const commit = await git(ctx, "rev-parse", "--verify", `${ref}^{commit}`);
  const key = `ref-${commit.slice(0, 16)}-s${stage}${target ? `-${target}` : ""}`;
  const bin = await cached(ctx, key, async (out) => {
    const src = join(dirs.refs, commit.slice(0, 16));
    if (!existsSync(join(src, "src"))) {
      const tmp = `${src}.tmp`;
      rmSync(tmp, { recursive: true, force: true });
      mkdirSync(tmp, { recursive: true });
      const tar = join(tmp, "src.tar");
      await git(ctx, "archive", "-o", tar, commit, "src");
      built(await ctx.exec(["tar", "-xf", tar, "-C", tmp]), "the source archive");
      rmSync(tar);
      renameSync(tmp, src);
    }
    // The commit names the compiler and the stdlib it was built with.
    const pin = JSON.parse(await git(ctx, "show", `${commit}:tools/harness/toolchain.json`)) as {
      xlc: { version: string };
      std: { tag: string; commit: string };
    };
    const by = stage > 1 ? (await buildRef(ctx, ref, stage - 1)).bin : await release(ctx, pin.xlc.version);
    const std = await harness(ctx, ["flags"], { env: { HARNESS_STD: undefined, HARNESS_STD_TAG: pin.std.tag, HARNESS_STD_COMMIT: pin.std.commit } });
    built(std, `xl-std ${pin.std.tag}`);
    const argv = [by, "src/main.xl", ...std.stdout.trim().split("\n"), "-O3", ...(target ? ["--target", target] : []), "-o", out];
    built(await ctx.exec(argv, { cwd: src, label: `build ${ref}` }), ref);
  });
  return { bin, commit };
}

/** `main at 5fb924b "subject"`, with the tag when the commit has one. */
async function commitName(ctx: JobContext, commit: string, branch?: string): Promise<string> {
  const [short, subject] = (await git(ctx, "log", "-1", "--format=%h%n%s", commit)).split("\n");
  const tags = (await git(ctx, "tag", "--points-at", commit)).split("\n").filter(Boolean);
  return `${branch ? `${branch} at ` : "commit "}${short} "${subject}"${tags.length ? ` (tag ${tags.join(", ")})` : ""}`;
}

/** Where the tree stands. Only changes of what the compiler is built from make it another compiler. */
async function treeName(ctx: JobContext): Promise<string> {
  const inputs = ["src", "tools/harness/toolchain.json"];
  const branch = await git(ctx, "branch", "--show-current");
  const head = await commitName(ctx, "HEAD", branch || "detached HEAD");
  const status = await git(ctx, "status", "--porcelain", "--untracked-files=all", "--", ...inputs);
  if (!status) return `${head}, no local changes in the compiler`;
  const lines = await git(ctx, "diff", "HEAD", "--shortstat", "--", ...inputs);
  const count = (s: RegExp) => s.exec(lines)?.[1] ?? "0";
  const n = status.split("\n").length;
  return `${head}, WITH LOCAL CHANGES in the compiler: ${n} file${n > 1 ? "s" : ""}, +${count(/(\d+) insertion/)} -${count(/(\d+) deletion/)} lines, not committed`;
}

const RELEASE = /^v?(?:\d+\.\d+\.\d+(?:-[\w.]+)?|rc\.?\d+)$/;

/** `rc.17`, `rc17` and `v1.0.0-rc.17` are 1.0.0-rc.17. */
export function releaseVersion(spec: string): string | undefined {
  if (!RELEASE.test(spec)) return undefined;
  return spec.startsWith("rc") ? `1.0.0-rc.${spec.replace(/^rc\.?/, "")}` : spec.replace(/^v/, "");
}

/** The compiler `spec` names. `target`: a compiler that itself runs on that target. */
export async function compiler(ctx: JobContext, spec: string, target?: string): Promise<Compiler> {
  const m = /^(current|ref:.+?)(?:@([123]))?$/.exec(spec);
  const { path, from, source } = await ctx.lock("heavy", () => ctx.lock("cache", async () => {
    if (m) {
      const stage = Number(m[2] ?? 1);
      if (m[1] === "current") {
        const { bin, hash } = await buildCurrent(ctx, stage, target);
        return { path: bin, from: `src ${hash.slice(0, 12)}`, source: `${await treeName(ctx)} (src ${hash.slice(0, 12)})` };
      }
      const { bin, commit } = await buildRef(ctx, m[1]!.slice(4), stage, target);
      return { path: bin, from: `commit ${commit.slice(0, 9)}`, source: await commitName(ctx, commit) };
    }
    if (target) throw new CheckError(`${spec} cannot be built for ${target}: use current or ref:GITREF`);
    if (spec === "released") return { path: (await toolchain.releasedXlc()).path, from: "the pinned release", source: "" };
    const version = releaseVersion(spec);
    if (version) return { path: await release(ctx, version), from: "the release", source: "" };
    const file = resolve(root, spec);
    if (!existsSync(file)) throw new CheckError(`no compiler ${spec}: current, released, rc.N, ref:GITREF or a path`);
    return { path: file, from: dirname(file), source: `the file ${file}` };
  }));
  const version = await ctx.exec([path, "--version"], { quiet: true });
  if (version.code !== 0) throw new CheckError(`${spec} (${path}) does not run: ${tail(version)}`);
  const v = version.stdout.trim();
  return { spec, path, what: `${v}, ${from}`, source: source || `release ${v}` };
}

/** Each compiler once, in order. */
export async function compilers(ctx: JobContext, specs: readonly string[]): Promise<Compiler[]> {
  const out: Compiler[] = [];
  for (const s of [...new Set(specs)]) out.push(await compiler(ctx, s));
  return out;
}
