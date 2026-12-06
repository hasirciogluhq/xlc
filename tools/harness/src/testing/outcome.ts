import { fmt, style } from "../lib/output";
import type { Outcome } from "./types";

/**
 * The result line of a case: `ok   [unit/NAME] note | cost`, or `FAIL [unit/NAME] note | cost`
 * and the detail. The cost is the wall time of the case, the CPU time of its processes and the
 * largest peak memory of one of them: `wall 410 ms, cpu 380 ms, peak 45.2 MiB`.
 */
export function formatOutcome(o: Outcome): string {
  const c = style();
  const head = o.ok ? c.green("ok  ") : c.red("FAIL");
  const note = o.note ? ` ${o.ok ? c.dim(o.note) : o.note}` : "";
  const cost = c.dim(` | ${costOf(o)}`);
  const detail = !o.ok && o.detail ? `\n${o.detail.replace(/\n$/, "")}` : "";
  return `${head} [${o.id}]${note}${cost}${detail}\n`;
}

/** `wall 410 ms, cpu 380 ms, peak 45.2 MiB`; without processes only the wall time. */
export function costOf(o: Outcome): string {
  const wall = `wall ${fmt.ms(o.ms)}`;
  const u = o.usage;
  if (!u || u.processes === 0) return wall;
  return `${wall}, cpu ${fmt.ms(u.cpuMs)}, peak ${fmt.bytes(u.maxRss)}`;
}

export const passed = (id: string, ms: number, note?: string): Outcome => ({ id, ok: true, ms, note });

export const failed = (id: string, ms: number, detail: string, note?: string): Outcome => ({ id, ok: false, ms, detail, note });

/** `(build 120 ms, run 4 ms)`. */
export const phases = (buildMs: number, runMs: number): string =>
  `(build ${fmt.ms(buildMs)}, run ${fmt.ms(runMs)})`;
