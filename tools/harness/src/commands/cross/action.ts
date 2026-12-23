// The cross-target self-host check, run by hand on a Mac (docs/harness.md, "Self-host"). For each
// target the compiler under test cross-builds xlc from this tree for the target (stage 1x). Stage
// 1x runs in the target's environment and builds xlc again (stage 2), and stage 2 builds stage 3,
// there. Checks:
//   fixpoint   stages 2 and 3 are the same bytes (a stage 4 would be stage 3's bytes again).
//   host       stage 1x (made on the host) and stage 2 (made on the target) are the same bytes:
//              the same source compiled and linked by xlc's own linker for the same target.
// No stage needs a system tool: xlc links with its own linkers.
import { cp, realpath } from "node:fs/promises";
import { dirname, join } from "pathe";
import type { Context } from "../../cli";
import { COMPILER_LEVEL } from "../../lib/cmd";
import { HarnessError } from "../../lib/errors";
import { mkdirs, remove, sameBytes, size, tempDir, write } from "../../lib/fs";
import { log } from "../../lib/output";
import { repo } from "../../lib/paths";
import { capture, type SpawnOptions } from "../../lib/process";
import { commandCost, endLine, head, noteLine, phase, resultLine, startLine } from "../../lib/progress";

export const TARGETS = ["macos-x86_64", "linux-x86_64", "linux-arm64", "windows-x86_64"] as const;
type Target = (typeof TARGETS)[number];

export interface CrossOptions {
  keep?: string;
}

const IMAGE = "alpine:3.22";

/** The state of one run: the paths, the flags, the counts. */
interface Run {
  xlc: string;
  /** The tree, physical (no symlink): Docker mounts it. */
  root: string;
  work: string;
  /** The stdlib flags, every `-M NAME=DIR` with a physical DIR, and the level xlc is built at. */
  args: string[];
  /** The module roots of `args`. */
  dirs: string[];
  pass: number;
  fail: number;
  skip: number;
}

async function skip(run: Run, name: string, why: string): Promise<void> {
  run.skip++;
  await log.print(noteLine(`skip [cross/${name}] ${why}`));
}

/**
 * One build of xlc: `argv` must write `out`. Its output goes to `log`; a failure prints its head.
 */
async function build(run: Run, title: string, id: string, argv: string[], opts: SpawnOptions, out: string, logFile: string): Promise<boolean> {
  const r = await phase(title, id, async () => {
    await mkdirs(dirname(out));
    const c = await capture(argv, opts);
    await write(logFile, c.output);
    if (c.code !== 0 || (await size(out)) === 0) return { ok: false, note: `exit ${c.code}`, detail: head(c.output) };
    return { ok: true, note: "built" };
  });
  if (r.ok) run.pass++;
  else run.fail++;
  return r.ok;
}

/** Stage 1x: the compiler under test builds xlc for `triple` on the host. */
function crossBuild(run: Run, name: string, triple: string, out: string): Promise<boolean> {
  const argv = [run.xlc, "src/main.xl", ...run.args, "--target", triple, "-o", out];
  return build(run, `${name} stage 1x: the host compiler builds xlc for ${triple}`, `cross/${name}/stage1x`, argv,
    { cwd: run.root, label: `${name} stage 1x` }, out, join(run.work, name, "stage1x.log"));
}

/** Stages 2 and 3 in the target's environment; `argv(prev, out)` runs `prev` there. */
async function chain(run: Run, name: string, file: string, where: string, argv: (prev: string, out: string) => string[], opts: SpawnOptions): Promise<boolean> {
  const d = join(run.work, name);
  let prev = join(d, "stage1x", file);
  for (const s of [2, 3]) {
    const out = join(d, `stage${s}`, file);
    const ok = await build(run, `${name} stage ${s}: stage ${s === 2 ? "1x" : 2} builds xlc ${where}`, `cross/${name}/stage${s}`,
      argv(prev, out), { ...opts, label: `${name} stage ${s}` }, out, join(d, `stage${s}.log`));
    if (!ok) return false;
    prev = out;
  }
  return true;
}

/** The fixpoint and host checks of target `name`, whose images are WORK/NAME/stageN/FILE. */
async function compare(run: Run, name: string, file: string): Promise<void> {
  const d = join(run.work, name);
  const at = (s: string) => join(d, s, file);
  const fixpoint = await phase(`${name} fixpoint: stages 2 and 3 are the same bytes`, `cross/${name}/fixpoint`, async () =>
    (await sameBytes(at("stage2"), at("stage3"))) ? { ok: true } : { ok: false, note: "stages 2 and 3 differ" },
  { self: true });
  const host = await phase(`${name} host: stage 1x and stage 2 are the same bytes`, `cross/${name}/host`, async () =>
    (await sameBytes(at("stage1x"), at("stage2")))
      ? { ok: true, note: "(the images are the same bytes)" }
      : { ok: false, note: `the images of stage 1x and stage 2 differ (${at("stage1x")}, ${at("stage2")})` },
  { self: true });
  for (const r of [fixpoint, host]) {
    if (r.ok) run.pass++;
    else run.fail++;
  }
}

/** x86_64-apple-darwin under Rosetta (`arch -x86_64`), on an arm64 Mac. */
async function macosX86(run: Run): Promise<void> {
  const name = "macos-x86_64";
  if (process.arch !== "arm64") return skip(run, name, "needs an arm64 Mac (on an Intel Mac this is the native chain of selfhost)");
  if ((await capture(["arch", "-x86_64", "/usr/bin/true"], { label: "arch -x86_64 true" })).code !== 0) {
    return skip(run, name, "Rosetta is not installed");
  }
  const d = join(run.work, name);
  await remove(d);
  await mkdirs(d);
  if (!(await crossBuild(run, name, "x86_64-apple-darwin", join(d, "stage1x", "xlc")))) return;
  const argv = (prev: string, out: string) => ["arch", "-x86_64", prev, "src/main.xl", ...run.args, "-o", out];
  if (await chain(run, name, "xlc", "under Rosetta", argv, { cwd: run.root })) await compare(run, name, "xlc");
}

/** x86_64- or aarch64-unknown-linux-gnu in Docker, in the alpine image, the paths mounted as they are. */
async function linux(run: Run, name: Target, triple: string, platform: string): Promise<void> {
  if (!Bun.which("docker") || (await capture(["docker", "info"], { label: "docker info" })).code !== 0) return skip(run, name, "no docker");
  if ((await capture(["docker", "image", "inspect", IMAGE], { label: "docker image inspect" })).code !== 0) {
    const pull = await capture(["docker", "pull", "-q", "--platform", platform, IMAGE], { label: "docker pull" });
    if (pull.code !== 0) {
      await skip(run, name, `cannot fetch the image ${IMAGE} for ${platform} (no network?)`);
      await log.print(`${head(pull.output, 20)}\n`);
      return;
    }
  }
  const d = join(run.work, name);
  await remove(d);
  await mkdirs(d);
  if (!(await crossBuild(run, name, triple, join(d, "stage1x", "xlc")))) return;
  const mounts = [run.root, ...run.dirs].flatMap((m) => ["-v", `${m}:${m}:ro`]);
  // The binary is the container's command itself (see testing/e2e/cases/linux-docker.ts on OrbStack bind mounts).
  const argv = (prev: string, out: string) =>
    ["docker", "run", "--rm", "--platform", platform, ...mounts, "-v", `${d}:${d}`, "-w", run.root, IMAGE, prev, "src/main.xl", ...run.args, "-o", out];
  if (await chain(run, name, "xlc", `in a ${platform} container`, argv, {})) await compare(run, name, "xlc");
}

/** The Mac path of drive C: of the bottle `kr` runs in, undefined when there is none. */
async function driveC(): Promise<string | undefined> {
  for (const bottle of Bun.env.KR_BOTTLE ? [Bun.env.KR_BOTTLE] : ["cs2", "cs2v"]) {
    const info = await capture(["kadeh", "bottle", "info", bottle, "--json"], { label: "kadeh bottle info" });
    if (info.code === 0) return join(JSON.parse(info.stdout).data.path, "prefix", "drive_c");
  }
  return undefined;
}

/**
 * x86_64-pc-windows-msvc under Wine: `kr EXE ARGS`. The sandbox of the bottle hides the Mac's folders,
 * and a drive mounted now shows only after the bottle restarts, so the sources and the stages are in a
 * folder of its drive C: during the run.
 */
async function windowsX86(run: Run): Promise<void> {
  const name = "windows-x86_64";
  if (!Bun.which("kr") || !Bun.which("kadeh")) return skip(run, name, "no kr");
  const c = await driveC();
  if (!c) return skip(run, name, "no bottle");
  const work = join(c, `xlc-cross-${process.pid}`);
  const inside: Run = { ...run, work };
  const win = (p: string) => `C:${p.slice(c.length)}`;
  try {
    await cp(join(run.root, "src"), join(work, "src"), { recursive: true });
    const wargs = [...run.args];
    for (const [i, a] of run.args.entries()) {
      if (run.args[i - 1] !== "-M") continue;
      const eq = a.indexOf("=");
      const copy = join(work, "modules", a.slice(0, eq));
      await cp(a.slice(eq + 1), copy, { recursive: true });
      wargs[i] = `${a.slice(0, eq)}=${win(copy)}`;
    }
    const d = join(work, name);
    if (await crossBuild(inside, name, "x86_64-pc-windows-msvc", join(d, "stage1x", "xlc.exe"))) {
      const argv = (prev: string, out: string) => ["kr", prev, win(join(work, "src/main.xl")), ...wargs, "-o", win(out)];
      if (await chain(inside, name, "xlc.exe", "under Wine", argv, {})) await compare(inside, name, "xlc.exe");
    }
    const kept = join(run.work, name);
    await remove(kept);
    await cp(d, kept, { recursive: true });
  } finally {
    await remove(work);
    run.pass = inside.pass;
    run.fail = inside.fail;
  }
}

export async function cross({ opts, args, toolchain }: Context<CrossOptions>): Promise<number> {
  const operands = [...(args[0] as string[])];
  const isTarget = (t: string): t is Target => (TARGETS as readonly string[]).includes(t);
  const first = operands[0];
  const xlcArg = first !== undefined && !isTarget(first) ? operands.shift() : undefined;
  for (const t of operands) if (!isTarget(t)) throw new HarnessError(`unknown target ${t} (one of: ${TARGETS.join(", ")})`);
  const targets = operands.length > 0 ? (operands as Target[]) : [...TARGETS];
  if (process.platform !== "darwin") throw new HarnessError("cross runs on macOS only");
  const xlc = await toolchain.compilerUnderTest(xlcArg);

  const temp = opts.keep ? undefined : await tempDir("cross");
  if (opts.keep) await mkdirs(opts.keep);
  const run: Run = {
    xlc: xlc.path,
    root: await realpath(repo.root),
    work: await realpath(opts.keep ?? temp!),
    args: [],
    dirs: [],
    pass: 0,
    fail: 0,
    skip: 0,
  };
  const std = await toolchain.stdFlags();
  for (let i = 0; i < std.length; i++) {
    const a = std[i]!;
    if (std[i - 1] === "-M") {
      const dir = await realpath(a.slice(a.indexOf("=") + 1));
      run.args.push(`${a.split("=")[0]}=${dir}`);
      run.dirs.push(dir);
    } else {
      run.args.push(a);
    }
  }
  run.args.push(COMPILER_LEVEL);

  await log.print(startLine(`cross: ${targets.join(", ")} with ${repo.short(xlc.path)}`));
  try {
    for (const t of targets) {
      if (t === "macos-x86_64") await macosX86(run);
      else if (t === "linux-x86_64") await linux(run, t, "x86_64-unknown-linux-gnu", "linux/amd64");
      else if (t === "linux-arm64") await linux(run, t, "aarch64-unknown-linux-gnu", "linux/arm64");
      else await windowsX86(run);
    }
  } finally {
    if (temp) await remove(temp);
  }
  const ok = run.fail === 0;
  const note = `${run.pass} passed, ${run.fail} failed, ${run.skip} skipped`;
  await log.print(endLine(resultLine({ ok, id: "cross", note }, commandCost())));
  return ok ? 0 : 1;
}
