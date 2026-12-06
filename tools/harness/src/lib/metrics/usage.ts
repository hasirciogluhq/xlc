/** What one process cost: wall time, CPU time (its own and its waited-for children's), peak memory. */
export interface Usage {
  wallMs: number;
  userMs: number;
  systemMs: number;
  /** The peak resident set in bytes. */
  maxRss: number;
  /** Context switches the process gave up (waiting) and was forced into. */
  ctxVoluntary?: number;
  ctxInvoluntary?: number;
  /** Block input and output operations. */
  opsIn?: number;
  opsOut?: number;
  signals?: number;
}

export const cpuMs = (u: Usage): number => u.userMs + u.systemMs;

/** The usage of an exited Bun process. */
export function usageOf(ru: Bun.ResourceUsage | undefined, wallMs: number): Usage {
  if (!ru) return { wallMs, userMs: 0, systemMs: 0, maxRss: 0 };
  return {
    wallMs,
    userMs: Number(ru.cpuTime.user) / 1000,
    systemMs: Number(ru.cpuTime.system) / 1000,
    maxRss: ru.maxRSS,
    ctxVoluntary: ru.contextSwitches.voluntary,
    ctxInvoluntary: ru.contextSwitches.involuntary,
    opsIn: ru.ops.in,
    opsOut: ru.ops.out,
    signals: ru.signalCount,
  };
}

/** A clock on Bun.nanoseconds. */
export class Stopwatch {
  readonly #start = Bun.nanoseconds();

  get ms(): number {
    return (Bun.nanoseconds() - this.#start) / 1e6;
  }
}
