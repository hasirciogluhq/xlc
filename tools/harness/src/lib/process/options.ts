import { basename } from "pathe";
import type { Usage } from "../metrics";

export interface SpawnOptions {
  /** The working directory; default: the harness's own. */
  cwd?: string;
  /** Variables added to the harness's environment. */
  env?: Record<string, string>;
  /** Kill the process after this long. */
  timeoutMs?: number;
  /** The name of the process in `--time`; default: the program and its first operand. */
  label?: string;
}

export interface ProcessResult {
  /** The exit status; 128 when a signal ended the process. */
  code: number;
  timedOut: boolean;
  usage: Usage;
}

export interface CapturedResult extends ProcessResult {
  /** stdout and stderr, joined line by line in the order the lines came. */
  output: string;
  /** stdout alone. */
  stdout: string;
}

/** The default label of a command line: `xlc main.xl`. */
export function labelOf(argv: readonly string[]): string {
  const operand = argv.slice(1).find((a) => !a.startsWith("-"));
  return [basename(argv[0] ?? "?"), operand ? basename(operand) : ""].join(" ").trim();
}
