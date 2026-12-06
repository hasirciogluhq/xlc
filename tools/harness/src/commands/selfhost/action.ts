// The self-host check (docs/harness.md, "Self-host"): the compiler under test builds xlc from this
// tree (stage 2), and stage 2 builds it again (stage 3). Stage 2 already runs code this tree
// generated, so stages 2 and 3 must be the same bytes (the fixpoint). A stage 4 would add nothing:
// it is stage 3 building the same source, and the compiler is deterministic.
import { chmod, copyFile } from "node:fs/promises";
import { dirname, join } from "pathe";
import type { Context } from "../../cli";
import { Xlc } from "../../lib/cmd";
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

/** Stages 2 and 3 and the fixpoint; stage 3, or undefined when a step failed. */
async function chain(xlc: Xlc, std: readonly string[], work: string): Promise<Xlc | undefined> {
  let prev = xlc;
  for (const s of [2, 3]) {
    const out = join(work, `stage${s}`, `xlc${host.exe}`);
    const built = await phase(`stage ${s}: stage ${s - 1} builds this tree`, `selfhost/stage${s}`, async () => {
      await mkdirs(dirname(out));
      const r = await prev.compile("src/main.xl", { flags: std, out, cwd: repo.root }, { label: `stage ${s} build` });
      return r.code === 0
        ? { ok: true, note: "built" }
        : { ok: false, note: `build failed (exit ${r.code})`, detail: head(r.output) };
    });
    if (!built.ok) return undefined;
    prev = new Xlc(out);
  }
  const stage2 = join(work, "stage2", `xlc${host.exe}`);
  const fixpoint = await phase("fixpoint: stages 2 and 3 are the same bytes", "selfhost/fixpoint", async () =>
    (await sameBytes(stage2, prev.path)) ? { ok: true, note: "stages 2 and 3 are the same bytes" } : { ok: false, note: "stages 2 and 3 differ" },
  { self: true });
  return fixpoint.ok ? prev : undefined;
}
