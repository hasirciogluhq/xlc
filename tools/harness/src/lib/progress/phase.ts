// The phases of a long command (selfhost, cross, build): each prints a start line when it begins
// and an end line when it ends; the end line is the result of the phase with its cost. lib/output
// puts the clock before every line. The cases inside a phase, such as the inputs of the diff,
// print the lines of a test case instead (testing/outcome.ts).
//
//   ==> stage 2: stage 1 builds this tree
//   <== ok   [selfhost/stage2] built | wall 10.9s, cpu 10.7s, peak 2.05 GiB
import { log, style } from "../output";
import { type Cost, costText, metered, type MeterOptions } from "./cost";

/** The result of a phase or a check. */
export interface StepResult {
  ok: boolean;
  /** `selfhost/stage2`: the name in the result line. */
  id: string;
  note?: string;
  /** What a failure shows below its line. */
  detail?: string;
}

/** `ok   [id] note | cost`, or `FAIL [id] note | cost` and the detail. */
export function resultLine(r: StepResult, cost?: Cost): string {
  const c = style();
  const head = r.ok ? c.green("ok  ") : c.red("FAIL");
  const note = r.note ? ` ${r.note}` : "";
  const tail = cost ? c.dim(` | ${costText(cost)}`) : "";
  const detail = !r.ok && r.detail ? `\n${r.detail.replace(/\n$/, "")}` : "";
  return `${head} [${r.id}]${note}${tail}${detail}`;
}

/** `==> TEXT`: a phase starts. */
export const startLine = (text: string): string => `${style().bold("==>")} ${text}\n`;

/** `<== TEXT`: a phase ends. */
export const endLine = (text: string): string => `${style().bold("<==")} ${text}\n`;

/** `--   TEXT`: a note between phases. */
export const noteLine = (text: string): string => `--   ${text}\n`;

/** The first `n` lines of a text, for a failure. */
export function head(text: string, n = 40): string {
  const lines = text.replace(/\n$/, "").split("\n");
  return lines.length <= n ? lines.join("\n") : `${lines.slice(0, n).join("\n")}\n... (${lines.length - n} more lines)`;
}

export interface PhaseOptions extends MeterOptions {
  /** Where the lines go; default: stdout. A check passes its own (lib/progress/checks.ts). */
  print?: (text: string) => Promise<void>;
}

/** Runs one phase between its start line and its end line; an exception is a failure. */
export async function phase(
  title: string,
  id: string,
  body: () => Promise<Omit<StepResult, "id">>,
  opts: PhaseOptions = {},
): Promise<StepResult & { cost: Cost }> {
  const print = opts.print ?? ((text: string) => log.print(text));
  await print(startLine(title));
  const { value, cost } = await metered(async () => {
    try {
      return await body();
    } catch (e) {
      return { ok: false, note: e instanceof Error ? e.message : String(e) };
    }
  }, opts);
  const result = { ...value, id };
  await print(endLine(resultLine(result, cost)));
  return { ...result, cost };
}
