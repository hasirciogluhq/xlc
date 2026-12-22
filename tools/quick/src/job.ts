// A job: one check, run by a process of its own (worker.ts). Its folder .mcp/logs/ID holds
// job.json (the record), output.log (what the programs printed) and worker.log. Only the worker
// writes the record once it runs, so any number of clients can read and wait.
import { closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "pathe";
import { logDir, root, writeWhole } from "./paths";
import { dirs } from "./paths";
import { signalGroup, startOf } from "./procs";

export type JobState = "starting" | "queued" | "running" | "ok" | "failed" | "stopped" | "lost";

/** What a check gives back. */
export interface Result {
  ok: boolean;
  summary: string;
  data?: unknown;
}

/** The program a job runs now, as the watcher saw it last. */
export interface Live {
  label: string;
  pid: number;
  start: string;
  /** Text that names its processes outside the process group (Wine). */
  marker?: string;
  runMs: number;
  cpuMs: number;
  rssMb: number;
  /** How long it has neither printed nor used the CPU. */
  idleMs: number;
  outputBytes: number;
}

export interface Job {
  id: string;
  action: string;
  args: unknown;
  state: JobState;
  startedAt: number;
  endedAt?: number;
  /** The worker, and when it started: a pid alone may be used again. */
  pid?: number;
  start?: string;
  step?: string;
  live?: Live;
  result?: Result;
  error?: string;
}

const recordFile = (id: string) => join(logDir(id), "job.json");
export const outputFile = (id: string) => join(logDir(id), "output.log");
export const ended = (j: Job) => !["starting", "queued", "running"].includes(j.state);
export const writeJob = (j: Job) => writeWhole(recordFile(j.id), `${JSON.stringify(j, null, 2)}\n`);

const START_MS = 15_000;

/** The record of a job. A worker that is gone without a result makes it `lost`. */
export function readJob(id: string): Job {
  if (!/^[\w-]+$/.test(id) || !existsSync(recordFile(id))) throw new Error(`no job ${id}`);
  const read = () => JSON.parse(readFileSync(recordFile(id), "utf8")) as Job;
  const alive = (j: Job) => (j.pid ? startOf(j.pid) === j.start : Date.now() - j.startedAt < START_MS);
  let j = read();
  if (ended(j) || alive(j)) return j;
  // It may have ended between the two looks.
  j = read();
  if (ended(j) || alive(j)) return j;
  const why = readFileSync(join(logDir(id), "worker.log"), "utf8").trim().slice(-2000);
  return { ...j, state: "lost", error: `the worker is gone${why ? `: ${why}` : ""}` };
}

/** The jobs, newest first. */
export function listJobs(limit = Infinity): Job[] {
  if (!existsSync(dirs.logs)) return [];
  const ids = readdirSync(dirs.logs).filter((d) => existsSync(recordFile(d))).sort().reverse();
  return ids.slice(0, limit).map(readJob);
}

const stamp = () => new Date().toLocaleString("sv").replace(/[-:]/g, "").replace(" ", "-");

/** Starts the check in a worker that outlives this process. */
export function startJob(action: string, args: unknown): string {
  const id = `${stamp()}-${action.replaceAll("_", "-")}-${crypto.randomUUID().slice(0, 4)}`;
  mkdirSync(dirs.logs, { recursive: true });
  mkdirSync(logDir(id));
  writeJob({ id, action, args, state: "starting", startedAt: Date.now() });
  const log = openSync(join(logDir(id), "worker.log"), "w");
  Bun.spawn([process.execPath, join(root, "tools/quick/main.ts"), "__job", id], {
    cwd: root,
    env: { ...Bun.env, XLC_QUICK_STATE: dirs.state },
    stdin: "ignore",
    stdout: log,
    stderr: log,
    detached: true,
  }).unref();
  closeSync(log);
  return id;
}

/** Waits until the job ends, at most `ms`; the record as it is then. */
export async function waitJob(id: string, ms: number): Promise<Job> {
  const until = Date.now() + ms;
  for (;;) {
    const j = readJob(id);
    const left = until - Date.now();
    if (ended(j) || left <= 0) return j;
    await Bun.sleep(Math.min(left, 150));
  }
}

/** Ends the processes of a program: its group, and the ones `marker` names. */
export function killProgram(p: { pid: number; marker?: string }, signal: NodeJS.Signals): void {
  signalGroup(p.pid, signal);
  if (p.marker) Bun.spawnSync(["pkill", "-KILL", "-f", p.marker]);
}

/** Stops a job and the program it runs. */
export async function stopJob(id: string): Promise<Job> {
  let j = readJob(id);
  if (j.state === "starting") j = await waitStarted(id);
  if (!ended(j) && j.pid) {
    signalGroup(j.pid, "SIGTERM");
    j = await waitJob(id, 5000);
    if (!ended(j)) {
      signalGroup(j.pid!, "SIGKILL");
      j = await waitJob(id, 1000);
    }
  }
  // A worker that was killed leaves its program behind.
  if (j.state === "lost" && j.live && startOf(j.live.pid) === j.live.start) killProgram(j.live, "SIGKILL");
  return j;
}

async function waitStarted(id: string): Promise<Job> {
  let j = readJob(id);
  while (j.state === "starting") {
    await Bun.sleep(50);
    j = readJob(id);
  }
  return j;
}

/** A part of the output: from byte `from`, or the last `max` bytes; `grep` keeps matching lines. */
export function readOutput(id: string, opts: { from?: number; max?: number; grep?: string } = {}) {
  const max = opts.max ?? 6000;
  readJob(id);
  const file = outputFile(id);
  const size = existsSync(file) ? statSync(file).size : 0;
  if (size === 0) return { text: "", from: 0, next: 0, size };
  const all = readFileSync(file);
  if (opts.grep) {
    const re = new RegExp(opts.grep);
    const lines = all.subarray(opts.from ?? 0).toString().split("\n").filter((l) => re.test(l));
    return { text: lines.join("\n").slice(-max), from: opts.from ?? 0, next: all.length, size: all.length };
  }
  const from = Math.min(opts.from ?? Math.max(0, all.length - max), all.length);
  const next = Math.min(from + max, all.length);
  return { text: all.subarray(from, next).toString(), from, next, size: all.length };
}
