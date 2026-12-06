import type { Context } from "../../cli";
import { exists } from "../../lib/fs";
import { Stopwatch } from "../../lib/metrics";
import { log } from "../../lib/output";
import { hostPath } from "../../lib/paths";
import { runSuites, slowestTable, summaryLine, tally } from "../../testing";
import { makeSuites, SUITE_NAMES } from "./suites";

export interface UnitOptions {
  jobs: number;
  source?: boolean;
  xlc?: string;
  suite?: string[];
  slowest?: number | true;
}

/**
 * The compiler and the patterns of the operands: the first operand that is a file, not a .xl, is
 * the compiler (`h unit build/xlc` as well as `h unit --xlc build/xlc`).
 */
export async function splitOperands(operands: readonly string[], xlc?: string): Promise<{ xlc?: string; patterns: string[] }> {
  const patterns: string[] = [];
  for (const a of operands) {
    if (xlc === undefined && !a.endsWith(".xl") && (await exists(hostPath(a)))) xlc = a;
    else patterns.push(a);
  }
  return { xlc, patterns };
}

export async function unit({ opts, args, toolchain }: Context<UnitOptions>): Promise<number> {
  const split = await splitOperands(args[0] as string[], opts.xlc);
  const xlc = await toolchain.compilerUnderTest(split.xlc);
  const suites = makeSuites(opts.suite ?? SUITE_NAMES, xlc, toolchain, opts.source ?? false);
  const clock = new Stopwatch();
  const runs = await runSuites(suites, { jobs: opts.jobs, patterns: split.patterns });
  await log.print(summaryLine("unit", runs, clock.ms, opts.jobs));
  if (opts.slowest) await log.print(slowestTable(runs, opts.slowest === true ? 10 : opts.slowest));
  return tally(runs).failed === 0 ? 0 : 1;
}
