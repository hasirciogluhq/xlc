// Runs suites: every case of a suite `jobs` at a time. Each case prints a line when it starts,
// its steps print theirs, and its result line comes when it ends; the stamps of the lines
// (lib/output) give the time between any two.
import { measured } from "../lib/metrics";
import { log } from "../lib/output";
import { repo } from "../lib/paths";
import { orderedMap } from "../lib/pool";
import { formatOutcome, started } from "./outcome";
import type { Outcome, Suite, SuiteRun } from "./types";

export interface RunOptions {
  jobs: number;
  /** Keep the cases whose label (default: path relative to the root) holds one of these; none keeps all. */
  patterns: readonly string[];
}

const picks = (suite: Suite, patterns: readonly string[]) => (item: string) =>
  patterns.length === 0 || patterns.some((p) => (suite.label?.(item) ?? repo.short(item)).includes(p));

/** Prints the result lines that are not out yet, at once. */
export function report(list: readonly Outcome[]): void {
  for (const o of list) {
    if (o.printed) continue;
    log.write(formatOutcome(o));
    o.printed = true;
  }
}

/** Runs one case; a result line without a cost of its own gets the cost of the case. */
async function runCase(suite: Suite, item: string, index: number): Promise<Outcome[]> {
  const id = suite.idOf?.(item);
  if (id) started(id);
  const { value, usage, steps } = await measured(() => suite.run(item, index), id);
  const list = Array.isArray(value) ? value : [value];
  for (const o of list) {
    o.usage ??= usage;
    o.steps ??= steps;
  }
  report(list);
  return list;
}

/** Runs one suite; its cases are found first, its preparation done only when it has cases. */
async function runSuite(suite: Suite, opts: RunOptions): Promise<SuiteRun> {
  const { value: outcomes, usage } = await measured(async () => {
    const items = (await suite.discover()).filter(picks(suite, opts.patterns));
    if (items.length === 0) return [];
    try {
      await suite.prepare?.();
      return (await orderedMap(items, opts.jobs, (item, i) => runCase(suite, item, i))).flat();
    } finally {
      await suite.dispose?.();
      await log.flush();
    }
  });
  return { suite: suite.name, outcomes, usage };
}

/** Runs the suites one after another. */
export async function runSuites(suites: readonly Suite[], opts: RunOptions): Promise<SuiteRun[]> {
  const runs: SuiteRun[] = [];
  for (const s of suites) runs.push(await runSuite(s, opts));
  return runs;
}
