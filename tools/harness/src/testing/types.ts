import type { ScopeUsage, StepUsage } from "../lib/metrics";

/** The result of one test case: one result line. */
export interface Outcome {
  /** `unit/diag/NAME`, `e2e/exit`: the name in the result line. */
  id: string;
  ok: boolean;
  /** The case did not run here: `ok` is true, the line says `skip` and why in `note`. */
  skipped?: boolean;
  /** Text after the name: `build`, `exit 1, want 0`, the reason of a skip. */
  note?: string;
  /** What a failure shows below its line: the problems and the compiler output. */
  detail?: string;
  /** The wall time of the whole case. */
  ms: number;
  /** What the processes of the case cost: the runner fills it in when the case does not. */
  usage?: ScopeUsage;
  /** The named steps of the case (lib/metrics `step`), in the order they started. */
  steps?: StepUsage[];
  /** The line is out already: a case of several checks prints each when it ends. */
  printed?: boolean;
}

/** A kind of test case: where they are and how one runs. */
export interface Suite {
  /** `diag`, `mir`, `programs`, `e2e`. */
  readonly name: string;
  /** The cases of the suite: full paths of programs, sorted, or the keys of named cases. */
  discover(): Promise<string[]>;
  /** What a pattern of the command line is matched against; default: the path from the root. */
  label?(item: string): string;
  /**
   * The name of the case in its lines (`unit/diag/NAME`): the runner prints its start line and
   * its steps print under it. A suite without it prints its own (e2e: one per check).
   */
  idOf?(item: string): string;
  /** Work done once before the first case, such as the std unit. */
  prepare?(): Promise<void>;
  /** One result line, or several (a sequence of checks that must run in order), or none. */
  run(item: string, index: number): Promise<Outcome | Outcome[]>;
  /** Cleanup after the last case. */
  dispose?(): Promise<void>;
}

export interface SuiteRun {
  suite: string;
  outcomes: Outcome[];
  /** What every process of the suite cost, its preparation included. */
  usage: ScopeUsage;
}
