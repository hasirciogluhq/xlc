// How past jobs were used: runs, failures and times per check, and the common errors.
import type { Job, JobState } from "./job";

const UNENDED: readonly JobState[] = ["starting", "queued", "running"];
const BUILD_LINE = /^-- harness build: exit \d+, (\d+) ms/gm;
const ERROR_CHARS = 130;
const ERROR_ROWS = 15;

const sum = (x: number[]) => x.reduce((a, b) => a + b, 0);
const seconds = (ms: number) => Number((ms / 1000).toFixed(1));
const median = (x: number[]) => [...x].sort((a, b) => a - b)[x.length >> 1] ?? 0;

/** The checks by total time, the largest first; the errors by count. Unended jobs are left out. */
export function usageOf(jobs: { job: Job; log: string }[]) {
  const checks = new Map<string, { runs: number; failed: number; ms: number[]; builds: number; buildMs: number }>();
  const errors = new Map<string, { check: string; error: string; count: number }>();
  for (const { job, log } of jobs) {
    if (UNENDED.includes(job.state)) continue;
    const c = checks.get(job.action) ?? { runs: 0, failed: 0, ms: [], builds: 0, buildMs: 0 };
    checks.set(job.action, c);
    c.runs++;
    if (job.state !== "ok") c.failed++;
    // A lost job has no end.
    if (job.endedAt) c.ms.push(job.endedAt - job.startedAt);
    const built = [...log.matchAll(BUILD_LINE)].map((m) => Number(m[1]));
    if (built.length) c.builds++;
    c.buildMs += sum(built);
    if (job.error) {
      const error = job.error.split("\n")[0]!.slice(0, ERROR_CHARS);
      const key = `${job.action}: ${error}`;
      const e = errors.get(key) ?? { check: job.action, error, count: 0 };
      errors.set(key, e);
      e.count++;
    }
  }
  return {
    checks: [...checks]
      .map(([name, c]) => ({ name, runs: c.runs, failed: c.failed, median_s: seconds(median(c.ms)), total_s: seconds(sum(c.ms)), builds: c.builds, build_s: seconds(c.buildMs) }))
      .sort((a, b) => b.total_s - a.total_s),
    errors: [...errors.values()].sort((a, b) => b.count - a.count).slice(0, ERROR_ROWS),
  };
}
