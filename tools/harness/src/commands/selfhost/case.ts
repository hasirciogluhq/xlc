// One case of a selfhost check (a diff input, a digest target), printed as a test case is
// (testing/outcome.ts): a line when it starts, then its result line with its cost.
import { measured, Stopwatch } from "../../lib/metrics";
import type { CheckContext, StepResult } from "../../lib/progress";
import { formatOutcome, started } from "../../testing/outcome";

/** Runs one case; whether it passed. An exception is a failure. */
export async function runCase(id: string, ctx: CheckContext, body: () => Promise<Omit<StepResult, "id">>): Promise<boolean> {
  started(id);
  const clock = new Stopwatch();
  const { value, usage, steps } = await measured(async () => {
    try {
      return await body();
    } catch (e) {
      return { ok: false, note: e instanceof Error ? e.message : String(e) };
    }
  }, id);
  await ctx.print(formatOutcome({ ...value, id, ms: clock.ms, usage, steps }));
  return value.ok;
}
