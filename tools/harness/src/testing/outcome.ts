import { progress, stepCost, totalCost } from "../lib/metrics";
import { style } from "../lib/output";
import type { Outcome } from "./types";

/**
 * The result line of a case: `ok   [ID] NOTE | STEPS | TOTAL`, `FAIL ...` and the detail below,
 * or `skip [ID] WHY`. After the first `|` comes the cost. STEPS, when a case has two or more,
 * gives each step its wall time, the CPU time (user and system) of its processes and the
 * largest peak memory of one of them:
 *
 *   ok   [e2e/exit] | build 102 ms cpu 90 ms peak 79.0 MiB; run 4 ms cpu 1 ms peak 1.2 MiB | wall 107 ms, cpu 91 ms, peak 79.0 MiB
 *
 * TOTAL is the same for the whole case. A step that ran no process shows its wall time only;
 * a skip that ran nothing shows no cost.
 */
export function formatOutcome(o: Outcome): string {
  const c = style();
  const head = o.skipped ? c.yellow("skip") : o.ok ? c.green("ok  ") : c.red("FAIL");
  const note = o.note ? ` ${o.ok && !o.skipped ? c.dim(o.note) : o.note}` : "";
  const ran = (o.usage?.processes ?? 0) > 0;
  const cost = o.skipped && !ran ? "" : c.dim(` | ${costOf(o)}`);
  const detail = !o.ok && o.detail ? `\n${o.detail.replace(/\n$/, "")}` : "";
  return `${head} [${o.id}]${note}${cost}${detail}\n`;
}

/** The steps, when there are two or more, then the total. */
export function costOf(o: Outcome): string {
  const steps = o.steps ?? [];
  const total = totalCost(o.ms, o.usage);
  return steps.length >= 2 ? `${steps.map(stepCost).join("; ")} | ${total}` : total;
}

/** The line of a case that starts: `..   [ID] started`. */
export const started = (id: string): void => progress(id, "started");

export const passed = (id: string, ms: number, note?: string): Outcome => ({ id, ok: true, ms, note });

export const failed = (id: string, ms: number, detail: string, note?: string): Outcome => ({ id, ok: false, ms, detail, note });

export const skipped = (id: string, ms: number, why: string): Outcome => ({ id, ok: true, skipped: true, ms, note: why });
