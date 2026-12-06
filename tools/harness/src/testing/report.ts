// The end of a test run: one summary line, and the slowest cases when asked.
import { fmt, style, table } from "../lib/output";
import type { Outcome, SuiteRun } from "./types";

export interface Tally {
  passed: number;
  failed: number;
}

export function tally(runs: readonly SuiteRun[]): Tally {
  const all = runs.flatMap((r) => r.outcomes);
  const failed = all.filter((o) => !o.ok).length;
  return { passed: all.length - failed, failed };
}

/** `unit: 214 passed, 0 failed (129 diag, 0 mir, 85 programs, 27.2 s, 8 at a time)`. */
export function summaryLine(name: string, runs: readonly SuiteRun[], ms: number, jobs: number): string {
  const { passed, failed } = tally(runs);
  const c = style();
  const counts = runs.map((r) => `${r.outcomes.length} ${r.suite}`).join(", ");
  const result = failed === 0 ? c.green(`${passed} passed`) : `${passed} passed`;
  const failures = failed === 0 ? `${failed} failed` : c.red(`${failed} failed`);
  return `${name}: ${result}, ${failures} (${counts}, ${fmt.ms(ms)}, ${jobs} at a time)\n`;
}

/** The `n` slowest cases of all suites. */
export function slowestTable(runs: readonly SuiteRun[], n: number): string {
  const rows = runs
    .flatMap((r) => r.outcomes)
    .sort((a: Outcome, b: Outcome) => b.ms - a.ms)
    .slice(0, n)
    .map((o) => [o.id, fmt.ms(o.ms), o.ok ? "ok" : "FAIL"]);
  return rows.length === 0 ? "" : `\nslowest ${rows.length}:\n${table({ head: ["case", "wall", "result"], rows, numeric: [1] })}`;
}
