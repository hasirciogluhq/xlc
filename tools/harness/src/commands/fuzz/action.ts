import type { Context } from "../../cli";
import { withTempDir } from "../../lib/fs";
import { log } from "../../lib/output";
import { orderedMap } from "../../lib/pool";
import { generate, Judge, printProgram, type Program, reduce, type Verdict, wayOf } from "../../testing/fuzz";

export interface FuzzOptions {
  xlc?: string;
  jobs: number;
  seed: number;
  count: number;
  ways: string;
  strict?: boolean;
  reduce?: boolean;
  reduceSeconds: number;
  print?: boolean;
}

interface Failure {
  seed: number;
  verdict: Verdict;
}

export async function fuzz({ opts, args, toolchain }: Context<FuzzOptions>): Promise<number> {
  const seeds = Array.from({ length: opts.count }, (_, i) => opts.seed + i);
  if (opts.print) {
    for (const s of seeds) await log.print(printProgram(generate(s)));
    return 0;
  }
  const xlc = await toolchain.compilerUnderTest((args[0] as string | undefined) ?? opts.xlc);
  const ways = opts.ways.split(",").map(wayOf);
  return withTempDir("fuzz", async (dir) => {
    const judge = new Judge(xlc, toolchain, ways, dir, opts.strict);
    await judge.prepare();
    const kinds = new Map<string, Failure[]>();
    let ran = 0, skipped = 0;
    await orderedMap(
      seeds,
      opts.jobs,
      (seed) => judge.judge(generate(seed)),
      async (verdict, i) => {
        if (verdict.kind === "skip") skipped++;
        else ran++;
        if (verdict.kind === "ok" || verdict.kind === "skip") return;
        const seed = seeds[i]!;
        const same = kinds.get(verdict.kind) ?? [];
        kinds.set(verdict.kind, [...same, { seed, verdict }]);
        // The first of a kind in full, the others by their seed.
        const detail = same.length === 0 ? verdict.detail.split("\n", 12).join("\n").replace(/\n*$/, "\n") : "";
        await log.print(`FAIL [fuzz/${seed}] ${verdict.way?.name} ${verdict.kind}\n${detail}`);
      },
    );
    if (opts.reduce) {
      for (const [kind, [first]] of kinds) {
        const small = await cutDown(judge, first!, opts);
        await log.print(`[fuzz/${first!.seed}] ${first!.verdict.way?.name} ${kind}, cut down:\n${printProgram(small)}\n${(await judge.judge(small)).detail}\n`);
      }
    }
    const failed = [...kinds.values()].reduce((n, l) => n + l.length, 0);
    await log.print(
      `fuzz: ${ran - failed} passed, ${failed} failed, ${skipped} skipped ` +
        `(seeds ${opts.seed} to ${opts.seed + opts.count - 1}, ways ${opts.ways})\n`,
    );
    for (const [kind, l] of kinds) await log.print(`  ${l.length} ${kind}: ${l.slice(0, 12).map((f) => f.seed).join(" ")}\n`);
    return failed === 0 ? 0 : 1;
  });
}

function cutDown(judge: Judge, { seed, verdict }: Failure, opts: FuzzOptions): Promise<Program> {
  const fails = async (p: Program) => (await judge.judge(p, [verdict.way!])).kind === verdict.kind;
  return reduce(generate(seed), fails, opts.jobs, Date.now() + opts.reduceSeconds * 1000);
}
