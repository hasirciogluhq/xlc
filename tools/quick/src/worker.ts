// The process of one job. It runs the check and every program the check starts, watches each
// program and ends one that hangs, runs too long or prints without end.
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "pathe";
import { z } from "zod";
import { findAction } from "./actions";
import { diskRefusal, freeGb } from "./disk";
import { type Job, killProgram, type Live, outputFile, readJob, type Result, writeJob } from "./job";
import { type LockName, withLock } from "./lock";
import { logDir, scratchDir } from "./paths";
import { processes, startOf } from "./procs";

/** How a program ended. `stuck`: no output and no CPU time. `spinning`: over its time, busy. */
export type Verdict = "exit" | "signal" | "stuck" | "spinning" | "timeout" | "crash" | "output-limit";

export interface Ran {
  verdict: Verdict;
  code: number;
  signal?: string;
  stdout: string;
  stderr: string;
  ms: number;
  cpuMs: number;
  maxRss: number;
  /** For a hang: what its threads were doing. */
  stack?: string;
}

export interface ExecOptions {
  label?: string;
  cwd?: string;
  env?: Record<string, string | undefined>;
  stdin?: string;
  timeoutMs?: number;
  /** End the program after this long without output and CPU time; 0: never. */
  idleMs?: number;
  /** Text that names its processes outside the process group: a Windows program under Wine. */
  marker?: string;
  /** How often the watcher looks. A measurement looks less often. */
  pollMs?: number;
  /** Do not copy its output to the log. */
  quiet?: boolean;
}

const KEEP_BYTES = 16 << 20;
const LIMIT_BYTES = 64 << 20;

/** An expected failure of a check: its text is the answer, without a stack. */
export class CheckError extends Error {}

export class JobContext {
  #lastWrite = 0;
  /** What runs now: more than one only while twins are built. */
  readonly #running = new Set<Live>();
  stopping = false;

  constructor(readonly job: Job) {
    mkdirSync(this.dir, { recursive: true });
  }

  /** The scratch folder of the job, removed at its end unless the check keeps it. */
  get dir(): string {
    return scratchDir(this.job.id);
  }

  log(text: string): void {
    appendFileSync(outputFile(this.job.id), text.endsWith("\n") ? text : `${text}\n`);
  }

  save(change: Partial<Job> = {}): void {
    Object.assign(this.job, change);
    this.#lastWrite = Date.now();
    writeJob(this.job);
  }

  step(name: string): void {
    this.log(`== ${name}`);
    this.save({ step: name });
  }

  lock<T>(name: LockName, body: () => Promise<T>): Promise<T> {
    return withLock(
      name,
      () => {
        if (this.job.state === "queued") this.save({ state: "running" });
        return body();
      },
      () => this.save({ state: "queued", step: `waiting for the ${name} lock` }),
    );
  }

  /** Runs a program to its end, watched. */
  async exec(argv: readonly string[], o: ExecOptions = {}): Promise<Ran> {
    if (this.stopping) throw new CheckError("stopped");
    const { timeoutMs = 120_000, idleMs = 30_000, pollMs = 500 } = o;
    const label = o.label ?? argv[0]!.split("/").pop()!;
    if (!o.quiet) this.log(`$ ${argv.join(" ")}`);
    const winedbgs = o.marker ? new Set((await processes()).filter((p) => p.command.includes("winedbg")).map((p) => p.pid)) : undefined;
    const t0 = Bun.nanoseconds();
    const child = Bun.spawn([...argv], {
      cwd: o.cwd,
      env: o.env ? { ...Bun.env, ...o.env } : undefined,
      stdin: o.stdin === undefined ? "ignore" : new TextEncoder().encode(o.stdin),
      stdout: "pipe",
      stderr: "pipe",
      detached: true,
    });
    const live: Live = { label, pid: child.pid, start: "", marker: o.marker, runMs: 0, cpuMs: 0, rssMb: 0, idleMs: 0, outputBytes: 0 };
    this.job.live = live;
    this.#running.add(live);
    let verdict: Verdict | undefined;
    let stack: string | undefined;
    let lastProgress = Bun.nanoseconds();

    const end = (v: Verdict) => {
      verdict ??= v;
      killProgram(live, "SIGKILL");
    };
    const read = async (stream: ReadableStream<Uint8Array>): Promise<string> => {
      const text = new TextDecoder();
      let kept = "";
      for await (const chunk of stream) {
        live.outputBytes += chunk.length;
        lastProgress = Bun.nanoseconds();
        if (live.outputBytes <= KEEP_BYTES) {
          const s = text.decode(chunk, { stream: true });
          kept += s;
          if (!o.quiet) appendFileSync(outputFile(this.job.id), s);
        }
        if (live.outputBytes > LIMIT_BYTES) end("output-limit");
      }
      return kept;
    };
    const texts = [read(child.stdout), read(child.stderr)] as const;

    let done = false;
    const watch = (async () => {
      let seen = "";
      // A short program ends before the first look and costs no ps.
      await Promise.race([child.exited, Bun.sleep(Math.min(pollMs, 300))]);
      if (done || child.exitCode !== null || child.signalCode) return;
      live.start = startOf(child.pid);
      while (!done) {
        const table = await processes();
        if (done) return;
        const own = table.filter((p) => p.pgid === child.pid || (o.marker && p.command.includes(o.marker)));
        const cpu = own.reduce((s, p) => s + p.cpuMs, 0);
        // A child that ends takes its time with it, so any change of the set counts too.
        const now = own.map((p) => p.pid).join();
        if (Math.abs(cpu - live.cpuMs) >= 10 || now !== seen) lastProgress = Bun.nanoseconds();
        seen = now;
        live.cpuMs = cpu;
        live.rssMb = Math.round(own.reduce((s, p) => s + p.rssKb, 0) / 1024);
        live.runMs = Math.round((Bun.nanoseconds() - t0) / 1e6);
        live.idleMs = Math.round((Bun.nanoseconds() - lastProgress) / 1e6);
        if (Date.now() - this.#lastWrite > 900) this.save();
        const crashed = winedbgs && live.idleMs > 2000 && table.some((p) => p.command.includes("winedbg") && !winedbgs.has(p.pid));
        const over = live.runMs > timeoutMs;
        if (crashed) return end("crash");
        if (over || (idleMs > 0 && live.idleMs > idleMs)) {
          const busiest = own.filter((p) => p.pgid === child.pid).sort((a, b) => b.cpuMs - a.cpuMs)[0];
          if (busiest && !o.marker) stack = await this.#sample(busiest.pid);
          if (done) return;
          return end(live.idleMs > Math.min(idleMs || Infinity, 3000) ? "stuck" : cpu > live.runMs / 3 ? "spinning" : "timeout");
        }
        await Promise.race([child.exited, Bun.sleep(pollMs)]);
      }
    })();

    await child.exited;
    const ms = (Bun.nanoseconds() - t0) / 1e6;
    done = true;
    // A child it left behind may keep the pipes open: give the last output a moment, then end the group.
    const drained = await Promise.race([Promise.all(texts).then(() => true), Bun.sleep(1000).then(() => false)]);
    if (!drained) killProgram(live, "SIGKILL");
    const [stdout, stderr] = await Promise.all(texts);
    await watch;
    this.#running.delete(live);
    if (this.job.live === live) this.job.live = undefined;
    const ru = child.resourceUsage();
    const ran: Ran = {
      verdict: verdict ?? (child.signalCode ? "signal" : "exit"),
      code: child.exitCode ?? 128,
      signal: child.signalCode ? String(child.signalCode) : undefined,
      stdout,
      stderr,
      ms,
      cpuMs: ru ? Number(ru.cpuTime.total) / 1000 : 0,
      maxRss: ru?.maxRSS ?? 0,
      stack,
    };
    if (this.stopping) throw new CheckError("stopped");
    if (!o.quiet) this.log(`-- ${label}: ${describe(ran)}, ${ms.toFixed(0)} ms`);
    return ran;
  }

  /** What the threads of a hanging process do, from sample(1); the whole report goes to the log folder. */
  async #sample(pid: number): Promise<string | undefined> {
    const tool = Bun.which("sample");
    if (!tool) return undefined;
    const file = join(logDir(this.job.id), `stack-${pid}.txt`);
    const p = Bun.spawn([tool, String(pid), "1", "-mayDie", "-file", file], { stdout: "ignore", stderr: "ignore", stdin: "ignore", timeout: 10_000 });
    await p.exited;
    if (!existsSync(file)) return undefined;
    const graph = readFileSync(file, "utf8").split("Call graph:")[1]?.split("Total number in stack")[0] ?? "";
    return `${graph.split("\n").filter(Boolean).slice(0, 25).join("\n")}\n(whole report: ${file})`;
  }

  /** Stops the program that runs now; the check ends with it. */
  stop(): void {
    this.stopping = true;
    for (const p of this.#running) killProgram(p, "SIGKILL");
  }
}

export function describe(r: Pick<Ran, "verdict" | "code" | "signal">): string {
  switch (r.verdict) {
    case "exit": return `exit ${r.code}`;
    case "signal": return `killed by ${r.signal}`;
    case "stuck": return "stuck: no output and no CPU time (a deadlock, or it waits for something)";
    case "spinning": return "over its time with the CPU busy (an endless loop, or too slow)";
    case "timeout": return "over its time";
    case "crash": return "crashed (Wine started its debugger)";
    case "output-limit": return "printed too much";
  }
}

export async function runWorker(id: string): Promise<void> {
  const job = readJob(id);
  Object.assign(job, { state: "running", pid: process.pid, start: startOf(process.pid) });
  const ctx = new JobContext(job);
  ctx.save();
  const finish = (state: Job["state"], more: Partial<Job> = {}) => {
    if (!keep) rmSync(ctx.dir, { recursive: true, force: true });
    ctx.save({ state, endedAt: Date.now(), live: undefined, step: undefined, ...more });
    process.exit(state === "ok" ? 0 : 1);
  };
  let keep = false;
  const onStop = () => {
    ctx.stop();
    finish("stopped");
  };
  process.on("SIGTERM", onStop);
  process.on("SIGINT", onStop);
  try {
    const action = findAction(job.action);
    const refusal = diskRefusal(job.action, freeGb());
    if (refusal) throw new CheckError(refusal);
    keep = action.keepsFiles ?? false;
    const result: Result = await action.run(ctx, z.object(action.schema).strict().parse(job.args));
    ctx.log(`== ${result.ok ? "ok" : "FAILED"}: ${result.summary}`);
    finish(result.ok ? "ok" : "failed", { result });
  } catch (e) {
    const text = e instanceof CheckError ? e.message : ((e as Error).stack ?? String(e));
    ctx.log(`== FAILED: ${text}`);
    finish(ctx.stopping ? "stopped" : "failed", { error: text });
  }
}
