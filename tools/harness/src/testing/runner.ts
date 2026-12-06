// Runs suites: every case of a suite `jobs` at a time, results printed in file order.
import { measured } from "../lib/metrics";
import { log } from "../lib/output";
import { repo } from "../lib/paths";
import { orderedMap } from "../lib/pool";
import { formatOutcome } from "./outcome";
import type { Suite, SuiteRun } from "./types";

export interface RunOptions {
  jobs: number;
  /** Keep the cases whose path, relative to the root, holds one of these; none keeps all. */
  patterns: readonly string[];
}

const picks = (patterns: readonly string[]) => (file: string) =>
  patterns.length === 0 || patterns.some((p) => repo.short(file).includes(p));

/** Runs one suite; its cases are found first, its preparation done only when it has cases. */
async function runSuite(suite: Suite, opts: RunOptions): Promise<SuiteRun> {
  const files = (await suite.discover()).filter(picks(opts.patterns));
  if (files.length === 0) return { suite: suite.name, outcomes: [] };
  try {
    await suite.prepare?.();
    const runCase = async (f: string, i: number) => {
      const { value, usage } = await measured(() => suite.run(f, i));
      return { ...value, usage };
    };
    const outcomes = await orderedMap(files, opts.jobs, runCase, (o) => log.write(formatOutcome(o)));
    await log.flush();
    return { suite: suite.name, outcomes };
  } finally {
    await suite.dispose?.();
  }
}

/** Runs the suites one after another. */
export async function runSuites(suites: readonly Suite[], opts: RunOptions): Promise<SuiteRun[]> {
  const runs: SuiteRun[] = [];
  for (const s of suites) runs.push(await runSuite(s, opts));
  return runs;
}
