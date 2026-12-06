// The one place the harness starts a process: Bun.spawn, its usage measured and recorded.
import { addToScope, recorder, Stopwatch, usageOf } from "../metrics";
import { log } from "../output";
import { labelOf, type ProcessResult, type SpawnOptions } from "./options";

type Stdio = "inherit" | "pipe" | "ignore";

export interface Launched<Out extends Stdio> {
  process: Bun.Subprocess<"ignore" | "inherit", Out, Out>;
  /** Waits for the exit; measures and records the process. */
  finish(): Promise<ProcessResult>;
}

export function launch<Out extends Stdio>(
  argv: readonly string[],
  opts: SpawnOptions,
  out: Out,
  stdin: "inherit" | "ignore" = out === "inherit" ? "inherit" : "ignore",
): Launched<Out> {
  log.command(argv, opts.cwd);
  const clock = new Stopwatch();
  const process = Bun.spawn([...argv], {
    cwd: opts.cwd,
    env: opts.env ? { ...Bun.env, ...opts.env } : undefined,
    stdin,
    stdout: out,
    stderr: out,
    timeout: opts.timeoutMs,
  }) as Bun.Subprocess<"ignore" | "inherit", Out, Out>;
  const finish = async (): Promise<ProcessResult> => {
    await process.exited;
    const usage = usageOf(process.resourceUsage(), clock.ms);
    const code = process.signalCode ? 128 : (process.exitCode ?? 1);
    recorder.record({ label: opts.label ?? labelOf(argv), code, ...usage });
    addToScope(usage);
    return { code, timedOut: process.signalCode !== null && opts.timeoutMs !== undefined && usage.wallMs >= opts.timeoutMs, usage };
  };
  return { process, finish };
}
