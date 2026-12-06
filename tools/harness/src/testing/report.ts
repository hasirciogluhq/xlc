// The end of a test run: one summary line, and the slowest cases when asked.
import { addUsage, emptyUsage, totalCost } from "../lib/metrics";
import { fmt, style, table } from "../lib/output";
import type { Outcome, SuiteRun } from "./types";

export interface Tally {
  passed: number;
  failed: number;
  skipped: number;
}

export function tally(runs: readonly SuiteRun[]): Tally {
  const all = runs.flatMap((r) => r.outcomes);
  const failed = all.filter((o) => !o.ok).length;
  const skipped = all.filter((o) => o.skipped).length;
  return { passed: all.length - failed - skipped, failed, skipped };
}

/**
 * `unit: 214 passed, 0 failed (129 diag, 0 mir, 85 programs, 8 at a time) | wall 27.2s, cpu
 * 3m 1.2s, peak 310 MiB`: the cost is that of every process the suites ran, preparation included.
 */
export function summaryLine(name: string, runs: readonly SuiteRun[], ms: number, jobs: number): string {
  const { passed, failed, skipped } = tally(runs);
  const c = style();
  const counts = runs.map((r) => `${r.outcomes.length} ${r.suite}`).join(", ");
  const result = failed === 0 ? c.green(`${passed} passed`) : `${passed} passed`;
  const failures = failed === 0 ? `${failed} failed` : c.red(`${failed} failed`);
  const skips = skipped === 0 ? "" : `, ${c.yellow(`${skipped} skipped`)}`;
  const usage = emptyUsage();
  for (const r of runs) addUsage(usage, r.usage);
  return `${name}: ${result}, ${failures}${skips} (${counts}, ${jobs} at a time) | ${totalCost(ms, usage)}\n`;
}

/** The `n` slowest cases of all suites. */
export function slowestTable(runs: readonly SuiteRun[], n: number): string {
  const rows = runs
    .flatMap((r) => r.outcomes)
    .filter((o) => !o.skipped)
    .sort((a: Outcome, b: Outcome) => b.ms - a.ms)
    .slice(0, n)
    .map((o) => [o.id, fmt.ms(o.ms), fmt.ms(o.usage?.cpuMs ?? 0), fmt.bytes(o.usage?.maxRss ?? 0), o.ok ? "ok" : "FAIL"]);
  return rows.length === 0
    ? ""
    : `\nslowest ${rows.length}:\n${table({ head: ["case", "wall", "cpu", "peak", "result"], rows, numeric: [1, 2, 3] })}`;
}
