// The cost of one test case: every process the case starts adds its usage to the scope the case
// runs in, so cases that run at the same time keep their numbers apart. A case may name its
// steps (build, link, run); each step keeps its own wall time and the cost of its processes,
// and prints a line when it starts and when it ends.
import { AsyncLocalStorage } from "node:async_hooks";
import { log, style } from "../output";
import { usageText } from "./cost";
import { cpuMs, Stopwatch, type Usage } from "./usage";

/** What the processes of one scope cost together. */
export interface ScopeUsage {
  processes: number;
  /** User and system CPU time of all of them. */
  cpuMs: number;
  /** The largest peak resident set of any one of them, in bytes. */
  maxRss: number;
}

/** One named step of a case: its wall time and what its processes cost. */
export interface StepUsage extends ScopeUsage {
  name: string;
  wallMs: number;
}

interface Scope {
  usage: ScopeUsage;
  /** The name of the case in its lines, such as `unit/shifts`. */
  id?: string;
  /** The steps of a case, in the order they first started; none inside a step. */
  steps?: StepUsage[];
  parent?: Scope;
}

const current = new AsyncLocalStorage<Scope>();

export const emptyUsage = (): ScopeUsage => ({ processes: 0, cpuMs: 0, maxRss: 0 });

/** Adds `u` to `into`: the processes and the CPU time add up, the peak is the larger one. */
export function addUsage(into: ScopeUsage, u: ScopeUsage): void {
  into.processes += u.processes;
  into.cpuMs += u.cpuMs;
  into.maxRss = Math.max(into.maxRss, u.maxRss);
}

/** Adds a finished process to the scope it ran in and to every scope around it. */
export function addToScope(u: Usage): void {
  const one: ScopeUsage = { processes: 1, cpuMs: cpuMs(u), maxRss: u.maxRss };
  for (let s = current.getStore(); s; s = s.parent) addUsage(s.usage, one);
}

/** The progress line of a case: `..   [ID] TEXT`. */
export function progress(id: string, text: string): void {
  log.write(`${style().dim("..  ")} [${id}] ${style().dim(text)}\n`);
}

/**
 * Runs `task` in a scope of its own; its result, what its processes cost and its steps. A case
 * passes its `id`: its steps print their lines under it.
 */
export async function measured<T>(task: () => Promise<T>, id?: string): Promise<{ value: T; usage: ScopeUsage; steps: StepUsage[] }> {
  const scope: Scope = { usage: emptyUsage(), id, steps: [], parent: current.getStore() };
  const value = await current.run(scope, task);
  return { value, usage: scope.usage, steps: scope.steps ?? [] };
}

/**
 * Runs `task` as the step `name` of the case it runs in, with a line when it starts and one with
 * its cost when it ends. Steps of one name add up in the result line: two builds show as one
 * `build`. A step inside a step, or outside a case, is no step of its own.
 */
export async function step<T>(name: string, task: () => Promise<T>): Promise<T> {
  const parent = current.getStore();
  if (!parent?.steps) return task();
  const id = parent.id;
  const scope: Scope = { usage: emptyUsage(), parent };
  const clock = new Stopwatch();
  if (id) progress(id, `${name} started`);
  try {
    return await current.run(scope, task);
  } finally {
    const wallMs = clock.ms;
    if (id) progress(id, `${name} ended | ${usageText(wallMs, scope.usage)}`);
    const same = parent.steps.find((s) => s.name === name);
    if (same) {
      same.wallMs += wallMs;
      addUsage(same, scope.usage);
    } else {
      parent.steps.push({ name, wallMs, ...scope.usage });
    }
  }
}
