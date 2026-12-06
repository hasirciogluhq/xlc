import type { ScopeUsage } from "../lib/metrics";

/** The result of one test program. */
export interface Outcome {
  /** `unit/diag/NAME`: the name in the result line. */
  id: string;
  ok: boolean;
  /** Text after the name: `(build 120 ms, run 4 ms)`, `build`, `exit 1, want 0`. */
  note?: string;
  /** What a failure shows below its line: the problems and the compiler output. */
  detail?: string;
  /** The wall time of the whole case. */
  ms: number;
  /** What the processes of the case cost: the runner fills it in. */
  usage?: ScopeUsage;
}

/** A kind of test program: where they are and how one runs. */
export interface Suite {
  /** `diag`, `mir`, `programs`. */
  readonly name: string;
  /** The programs of the suite, full paths, sorted. */
  discover(): Promise<string[]>;
  /** Work done once before the first case, such as the std unit. */
  prepare?(): Promise<void>;
  run(file: string, index: number): Promise<Outcome>;
  /** Cleanup after the last case. */
  dispose?(): Promise<void>;
}

export interface SuiteRun {
  suite: string;
  outcomes: Outcome[];
}
