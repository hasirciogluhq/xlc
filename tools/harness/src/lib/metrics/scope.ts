// The cost of one test case: every process the case starts adds its usage to the scope the case
// runs in, so cases that run at the same time keep their numbers apart.
import { AsyncLocalStorage } from "node:async_hooks";
import { cpuMs, type Usage } from "./usage";

/** What the processes of one scope cost together. */
export interface ScopeUsage {
  processes: number;
  /** User and system CPU time of all of them. */
  cpuMs: number;
  /** The largest peak resident set of any one of them, in bytes. */
  maxRss: number;
}

const current = new AsyncLocalStorage<ScopeUsage>();

/** Adds a finished process to the scope it ran in, if any. */
export function addToScope(u: Usage): void {
  const s = current.getStore();
  if (!s) return;
  s.processes++;
  s.cpuMs += cpuMs(u);
  s.maxRss = Math.max(s.maxRss, u.maxRss);
}

/** Runs `task` in a scope of its own; its result and what its processes cost. */
export async function measured<T>(task: () => Promise<T>): Promise<{ value: T; usage: ScopeUsage }> {
  const usage: ScopeUsage = { processes: 0, cpuMs: 0, maxRss: 0 };
  const value = await current.run(usage, task);
  return { value, usage };
}
