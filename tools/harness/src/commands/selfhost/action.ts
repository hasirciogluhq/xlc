// The self-host check (docs/harness.md, "Self-host"): the compiler under test builds xlc from this
// tree (stage 2), and stage 2 builds it again (stage 3). Stage 2 already runs code this tree
// generated, so stages 2 and 3 must be the same bytes (the fixpoint). A stage 4 would add nothing:
// it is stage 3 building the same source, and the compiler is deterministic.
import { chmod, copyFile } from "node:fs/promises";
import { dirname, join } from "pathe";
import type { Context } from "../../cli";
import { COMPILER_LEVEL, DEBUG_LEVEL, Xlc } from "../../lib/cmd";
import { HarnessError } from "../../lib/errors";
import { exists, mkdirs, sameBytes, withTempDir } from "../../lib/fs";
import { host } from "../../lib/host";
import { log } from "../../lib/output";
import { hostPath, repo } from "../../lib/paths";
import {
  type Check,
  CheckSet,
  commandCost,
  endLine,
  head,
  noteLine,
  phase,
  resultLine,
  startLine,
} from "../../lib/progress";
import { e2eCheck, i686Check, unitCheck, xlCheck } from "./checks";
import { diffCheck } from "./diff";
import { digestsCheck } from "./digests";
import { type Part, partsOf, type SelfhostOptions } from "./options";

export async function selfhost({ opts, args, toolchain }: Context<SelfhostOptions>): Promise<number> {
  const parts = partsOf(opts);
  const want = (p: Part) => parts.has(p);
  const named = [...parts].join(",");
  // The compiler under test is needed by chain, stage1 and diff only: digests and xl read stage 3.
  const needs = want("chain") || want("stage1") || want("diff");
  const xlc = needs ? await toolchain.compilerUnderTest(args[0] as string | undefined) : undefined;
  const given3 = opts.stage3 ? new Xlc(hostPath(opts.stage3)) : undefined;
  if (given3 && !(await exists(given3.path))) throw new HarnessError(`no stage 3 at ${given3.path}`);
  const keep = opts.out ? hostPath(opts.out) : undefined;
  const digests = opts.digests ? hostPath(opts.digests) : undefined;
  let xlsrc = opts.xl ?? Bun.env.XL_SOURCE;
  if (xlsrc) {
    xlsrc = hostPath(xlsrc);
    if (!(await exists(join(xlsrc, "src", "main.xl")))) throw new HarnessError(`no src/main.xl in '${xlsrc}' (--xl)`, 1);
  }
  const std = await toolchain.stdFlags();

  const of = xlc ? repo.short(xlc.path) : `stage 3 ${repo.short(given3!.path)}`;
  await log.print(startLine(`selfhost: ${named} of ${of} (${opts.jobs} CPUs)`));
  const ok = await withTempDir("selfhost", async (work) => {
    const checks = new CheckSet(opts.jobs);
    // Stage 1 is tested while the chain is built.
    if (want("stage1")) {
      const stage1 = [unitCheck(1, xlc!, toolchain), e2eCheck(1, xlc!, toolchain)];
      await checks.start(want("chain") ? "checks of stage 1, while the chain builds" : "checks of stage 1", stage1, want("chain") ? 1 : 0);
    }
    let stage3 = given3;
    if (want("chain")) {
      stage3 = await chain(xlc!, std, work);
      if (!stage3) {
        await checks.finish();
        return false;
      }
    }
    const list: Check[] = [];
    if (want("chain")) list.push(i686Check(stage3!, std));
    if (want("stage3")) list.push(unitCheck(3, stage3!, toolchain), e2eCheck(3, stage3!, toolchain));
    if (want("diff")) list.push(diffCheck({ a: xlc!, b: stage3!, std, toolchain, shard: opts.shard }));
    if (want("digests")) list.push(digestsCheck(stage3!, std, digests!));
    if (want("xl")) {
      if (xlsrc) list.push(xlCheck(stage3!, std, xlsrc, work));
      else await log.print(noteLine("skip [selfhost/xl] no xl source (--xl <dir> or XL_SOURCE)"));
    }
    await checks.start("checks", list);
    if (!(await checks.finish())) return false;
    if (keep) {
      const copied = await phase(`copy stage 3 to ${repo.short(keep)}`, "selfhost/copy", async () => {
        await mkdirs(dirname(keep));
        await copyFile(stage3!.path, keep);
        if (!host.windows) await chmod(keep, 0o755);
        return { ok: true, note: `stage 3 copied to ${repo.short(keep)}` };
      }, { self: true });
      if (!copied.ok) return false;
    }
    return true;
  });
  const cost = commandCost();
  const note = ok ? `every check of ${named} passed` : `a check of ${named} failed`;
  await log.print(endLine(`${resultLine({ ok, id: "selfhost", note }, cost)}, ${cost.usage.processes - 1} processes`));
  return ok ? 0 : 1;
}

/**
 * Stages 2 and 3 at COMPILER_LEVEL and their fixpoint, then the fixpoint at DEBUG_LEVEL: stage 3
 * builds the tree at -O0 (stage 2 of -O0), which builds it again (stage 3 of -O0); the two must
 * be the same bytes, so the unoptimized compiler generates what the optimized one does. Stage 3,
 * or undefined when a step failed.
 */
async function chain(xlc: Xlc, std: readonly string[], work: string): Promise<Xlc | undefined> {
  const stage3 = await fixpoint(xlc, std, work, COMPILER_LEVEL, "");
  if (!stage3) return undefined;
  if (!(await oneThread(stage3, std, work))) return undefined;
  return (await fixpoint(stage3, std, work, DEBUG_LEVEL, `${DEBUG_LEVEL} `)) ? stage3 : undefined;
}

/**
 * Stage 3 builds the tree at COMPILER_LEVEL with `--threads 1`. Stage 3 itself was built with
 * one thread per CPU, so the two must be the same bytes: the output does not depend on the
 * thread count (src/util/parallel.xl).
 */
async function oneThread(stage3: Xlc, std: readonly string[], work: string): Promise<boolean> {
  const out = join(work, "threads1", `xlc${host.exe}`);
  const built = await phase("threads: stage 3 builds this tree with --threads 1", "selfhost/threads1", async () => {
    await mkdirs(dirname(out));
    const r = await stage3.compile("src/main.xl", { flags: [...std, COMPILER_LEVEL, "--threads", "1"], out, cwd: repo.root }, { label: "threads 1 build" });
    return r.code === 0 ? { ok: true, note: "built" } : { ok: false, note: `build failed (exit ${r.code})`, detail: head(r.output) };
  });
  if (!built.ok) return false;
  const same = await phase("threads: one thread and many give the same bytes", "selfhost/threads", async () =>
    (await sameBytes(out, stage3.path)) ? { ok: true, note: "the same bytes" } : { ok: false, note: "--threads 1 differs from stage 3" },
  { self: true });
  return same.ok;
}

/** Stages 2 and 3 of `xlc` at `level` and the fixpoint; stage 3, or undefined when a step failed. */
async function fixpoint(xlc: Xlc, std: readonly string[], work: string, level: string, tag: string): Promise<Xlc | undefined> {
  const id = tag === "" ? "" : `${tag.trim().replace(/^-/, "")}/`;
  let prev = xlc;
  for (const s of [2, 3]) {
    const out = join(work, `${id}stage${s}`, `xlc${host.exe}`);
    const by = s === 3 ? `${tag}stage 2` : tag === "" ? "stage 1" : "stage 3";
    const built = await phase(`${tag}stage ${s}: ${by} builds this tree at ${level}`, `selfhost/${id}stage${s}`, async () => {
      await mkdirs(dirname(out));
      const r = await prev.compile("src/main.xl", { flags: [...std, level], out, cwd: repo.root }, { label: `${tag}stage ${s} build` });
      return r.code === 0
        ? { ok: true, note: "built" }
        : { ok: false, note: `build failed (exit ${r.code})`, detail: head(r.output) };
    });
    if (!built.ok) return undefined;
    prev = new Xlc(out);
  }
  const stage2 = join(work, `${id}stage2`, `xlc${host.exe}`);
  const same = await phase(`${tag}fixpoint: stages 2 and 3 are the same bytes`, `selfhost/${id}fixpoint`, async () =>
    (await sameBytes(stage2, prev.path)) ? { ok: true, note: "stages 2 and 3 are the same bytes" } : { ok: false, note: "stages 2 and 3 differ" },
  { self: true });
  return same.ok ? prev : undefined;
}
