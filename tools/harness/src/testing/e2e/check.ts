// One e2e check: one result line, `ok   [e2e/ID]`, `FAIL [e2e/ID] WHY` or `skip [e2e/ID] WHY`,
// measured on its own with its steps.
import { measured, Stopwatch } from "../../lib/metrics";
import { failed, passed, skipped, started } from "../outcome";
import { report } from "../runner";
import type { Outcome } from "../types";
import type { E2eEnv } from "./env";

export type Verdict =
  | { kind: "ok"; suffix?: string }
  | { kind: "fail"; why: string; detail?: string; id?: string }
  | { kind: "skip"; why: string };

/** Passed; `suffix` goes into the name: `ok   [e2e/exit (Rosetta)]`. */
export const ok = (suffix?: string): Verdict => ({ kind: "ok", suffix });

/** Failed, with the output to show below the line. `id` names another check than this one. */
export const bad = (why: string, detail?: string, id?: string): Verdict => ({ kind: "fail", why, detail, id });

export const skip = (why: string): Verdict => ({ kind: "skip", why });

const full = (id: string): string => `e2e/${id}`;

/** Runs one check: a start line, its steps, its result. */
export async function check(id: string, body: () => Promise<Verdict>): Promise<Outcome> {
  const clock = new Stopwatch();
  started(full(id));
  const { value: v, usage, steps } = await measured(async (): Promise<Verdict> => {
    try {
      return await body();
    } catch (e) {
      return bad("the check threw", e instanceof Error ? (e.stack ?? e.message) : String(e));
    }
  }, full(id));
  const ms = clock.ms;
  const o =
    v.kind === "ok"
      ? passed(full(id) + (v.suffix ?? ""), ms)
      : v.kind === "fail"
        ? failed(full(v.id ?? id), ms, v.detail ?? "", v.why)
        : skipped(full(id), ms, v.why);
  const outcome: Outcome = { ...o, usage, steps };
  report([outcome]);
  return outcome;
}

/** A skip line of a check that runs nothing here. */
export const skipLine = (id: string, why: string): Outcome => ({ ...skipped(full(id), 0, why), usage: undefined, steps: [] });

/** One named piece of the e2e suite: one or more result lines, or none. */
export interface E2eCase {
  /** Unique; what a pattern of the command line is matched against. */
  key: string;
  run(env: E2eEnv): Promise<Outcome[]>;
}

/** A case of one check. */
export const single = (key: string, body: (env: E2eEnv) => Promise<Verdict>, id = key): E2eCase => ({
  key,
  run: async (env) => [await check(id, () => body(env))],
});

/** A case that only says why it does not run here. */
export const skipCase = (key: string, why: string, id = key): E2eCase => ({ key, run: async () => [skipLine(id, why)] });

/** The last lines of a text, as `tail -n`. */
export function tail(text: string, n: number): string {
  const lines = text.replace(/\n$/, "").split("\n");
  return lines.slice(-n).join("\n");
}

/** The first lines of a text, as `head -n`. */
export function head(text: string, n: number): string {
  return text.replace(/\n$/, "").split("\n").slice(0, n).join("\n");
}
