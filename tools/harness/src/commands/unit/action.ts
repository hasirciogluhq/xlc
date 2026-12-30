import type { Context } from "../../cli";
import { HarnessError } from "../../lib/errors";
import { exists } from "../../lib/fs";
import { emptyUsage, Stopwatch } from "../../lib/metrics";
import { log } from "../../lib/output";
import { hostPath } from "../../lib/paths";
import { report, runSuites, slowestTable, type SuiteRun, summaryLine, tally } from "../../testing";
import { skipped } from "../../testing/outcome";
import { WASM_TARGET, wasiMissing } from "../../testing/wasi";
import { makeSuites, SUITE_NAMES } from "./suites";

/** Programs at a time for wasm32 when `-j` is not given: each is a compiler or a Node. */
const WASM_JOBS = 4;

export interface UnitOptions {
  jobs: number;
  source?: boolean;
  xlc?: string;
  suite?: string[];
  slowest?: number | true;
  target?: string;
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

/** With `--target` only the test programs run. */
function suiteNames(opts: UnitOptions): readonly string[] {
  if (opts.target === undefined) return opts.suite ?? SUITE_NAMES;
  if (opts.target !== WASM_TARGET) throw new HarnessError(`unit: no target ${opts.target} (${WASM_TARGET})`);
  if (opts.suite?.some((s) => s !== "programs")) throw new HarnessError("unit: --target runs the suite programs only");
  return ["programs"];
}

/** The one skip line of a suite that cannot run here. */
function skippedRun(why: string): SuiteRun {
  const outcomes = [skipped(`unit/${WASM_TARGET}`, 0, why)];
  report(outcomes);
  return { suite: "programs", outcomes, usage: emptyUsage() };
}

export async function unit({ opts, args, command, toolchain }: Context<UnitOptions>): Promise<number> {
  const split = await splitOperands(args[0] as string[], opts.xlc);
  const xlc = await toolchain.compilerUnderTest(split.xlc);
  const wasm = opts.target !== undefined;
  const jobs = wasm && command.getOptionValueSource("jobs") === "default" ? Math.min(opts.jobs, WASM_JOBS) : opts.jobs;
  const suites = makeSuites(suiteNames(opts), xlc, toolchain, opts.source ?? false, wasm);
  const clock = new Stopwatch();
  const why = wasm ? await wasiMissing(await toolchain.std()) : undefined;
  const runs = why ? [skippedRun(why)] : await runSuites(suites, { jobs, patterns: split.patterns });
  await log.print(summaryLine("unit", runs, clock.ms, jobs));
  if (opts.slowest) await log.print(slowestTable(runs, opts.slowest === true ? 10 : opts.slowest));
  return tally(runs).failed === 0 ? 0 : 1;
}
