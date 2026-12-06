// The cost of a test case or one of its steps, as the result lines print it.
import { fmt } from "../output";
import type { ScopeUsage, StepUsage } from "./scope";

/** `1.02s cpu 290 ms peak 79.0 MiB`; without processes the wall time only. */
export function usageText(wallMs: number, u: ScopeUsage): string {
  const wall = fmt.ms(wallMs);
  return u.processes === 0 ? wall : `${wall} cpu ${fmt.ms(u.cpuMs)} peak ${fmt.bytes(u.maxRss)}`;
}

/** `build 1.02s cpu 290 ms peak 79.0 MiB`. */
export const stepCost = (s: StepUsage): string => `${s.name} ${usageText(s.wallMs, s)}`;

/** `wall 410 ms, cpu 380 ms, peak 45.2 MiB`; without processes only the wall time. */
export function totalCost(ms: number, u?: ScopeUsage): string {
  const wall = `wall ${fmt.ms(ms)}`;
  if (!u || u.processes === 0) return wall;
  return `${wall}, cpu ${fmt.ms(u.cpuMs)}, peak ${fmt.bytes(u.maxRss)}`;
}
