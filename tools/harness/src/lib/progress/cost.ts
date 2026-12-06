// What a step of a command cost: its wall time, the CPU time of its processes, and the largest
// peak memory of one of them (lib/metrics: a process adds its usage to every scope around it).
import { emptyUsage, measured, recorder, type ScopeUsage, Stopwatch, totalCost } from "../metrics";

/** The wall time of a step and what its processes cost. */
export interface Cost {
  ms: number;
  usage: ScopeUsage;
}

/** `wall 56.1s, cpu 55.2s, peak 1.1 GiB`. */
export const costText = (c: Cost): string => totalCost(c.ms, c.usage);

/** The CPU time of the harness process itself, in milliseconds. */
function selfCpuMs(): number {
  const u = process.cpuUsage();
  return (u.user + u.system) / 1000;
}

/** The peak resident set of the harness process itself, in bytes. */
const selfPeak = (): number => process.resourceUsage().maxRSS * 1024;

/** When the command started. */
const commandClock = new Stopwatch();

export interface MeterOptions {
  /**
   * Count the harness's own CPU time and peak memory too: for a step that works in the harness
   * (a compare, a copy) while nothing else runs.
   */
  self?: boolean;
}

/** Runs `task` in a scope of its own: its result and its cost. */
export async function metered<T>(task: () => Promise<T>, opts: MeterOptions = {}): Promise<{ value: T; cost: Cost }> {
  const clock = new Stopwatch();
  const cpu0 = opts.self ? selfCpuMs() : 0;
  const { value, usage } = await measured(task);
  const own: ScopeUsage = { ...usage };
  if (opts.self) {
    own.processes += 1;
    own.cpuMs += selfCpuMs() - cpu0;
    own.maxRss = Math.max(own.maxRss, selfPeak());
  }
  return { value, cost: { ms: clock.ms, usage: own } };
}

/**
 * What the command cost so far: its wall time, the CPU time of every process it ran and of the
 * harness itself, and the largest peak memory of one of them.
 */
export function commandCost(): Cost {
  const t = recorder.totals();
  const usage = emptyUsage();
  usage.processes = t.processes + 1;
  usage.cpuMs = t.userMs + t.systemMs + selfCpuMs();
  usage.maxRss = Math.max(t.maxRss, selfPeak());
  return { ms: commandClock.ms, usage };
}
