import type { Context } from "../../cli";
import type { Xlc } from "../../lib/cmd";
import { Stopwatch } from "../../lib/metrics";
import { log } from "../../lib/output";
import { E2eSuite, runSuites, slowestTable, summaryLine, tally } from "../../testing";
import type { Toolchain } from "../../toolchain";
import { splitOperands } from "../unit/action";

export interface E2eOptions {
  jobs: number;
  slowest?: number | true;
}

export interface E2eRun {
  xlc: Xlc;
  toolchain: Toolchain;
  jobs: number;
  /** Keep the cases whose name holds one of these; none keeps all. */
  patterns?: readonly string[];
  slowest?: number;
}

/** Runs the e2e suite: its result lines, then the summary line. 0 when no case failed, else 1. */
export async function runE2e({ xlc, toolchain, jobs, patterns = [], slowest }: E2eRun): Promise<number> {
  const clock = new Stopwatch();
  const std = await toolchain.std();
  const runs = await runSuites([new E2eSuite(xlc, std)], { jobs, patterns });
  await log.print(summaryLine("e2e", runs, clock.ms, jobs));
  if (slowest) await log.print(slowestTable(runs, slowest));
  return tally(runs).failed === 0 ? 0 : 1;
}

export async function e2e({ opts, args, toolchain }: Context<E2eOptions>): Promise<number> {
  const split = await splitOperands(args[0] as string[]);
  const xlc = await toolchain.compilerUnderTest(split.xlc);
  const slowest = opts.slowest === true ? 10 : opts.slowest;
  return runE2e({ xlc, toolchain, jobs: opts.jobs, patterns: split.patterns, slowest });
}
