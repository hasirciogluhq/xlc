// Checks that run at the same time. Each prints a start line, its output line by line as it
// comes, and an end line with its result and cost the moment it ends; a check that failed prints
// its FAIL lines again below its end line, so they stand together. While checks run, a line about
// every 30 seconds names each running check, how long it ran and how far it got.
//
// The checks share the CPUs: one that runs one process at a time holds one CPU, and the checks
// that run many at once share the rest equally (`-j` of each). A light check runs many processes
// that mostly wait (links, containers, small programs): it gets the share as its `-j` but holds
// one CPU, like a serial one.
import { log } from "../output";
import { span } from "./clock";
import { metered } from "./cost";
import { endLine, noteLine, resultLine, startLine, type StepResult } from "./phase";

export interface CheckContext {
  /** The processes the check may run at once. */
  jobs: number;
  /** Prints lines of the check's output, each with its line end. */
  print(text: string): Promise<void>;
  /** How far the check got, for the progress lines: `212/480`. */
  progress(text: string): void;
}

export interface Check {
  /** `selfhost/stage3/unit`: the name in the result line. */
  id: string;
  /** `stage 3 unit tests`: the name in the progress lines. */
  title: string;
  /** Runs many processes at once and takes a share of the CPUs; else it holds one. */
  parallel: boolean;
  /** With `parallel`: its processes mostly wait, so it holds one CPU for the share. */
  light?: boolean;
  run(ctx: CheckContext): Promise<Omit<StepResult, "id">>;
}

interface Running {
  title: string;
  started: number;
  /** The CPUs it holds. */
  holds: number;
  progress: string;
}

/** A result line of a failure, `FAIL [...]` or `<== FAIL [...]`, with or without colors. */
const isFailure = (line: string): boolean => /^(<== )?FAIL\b/.test(line.replace(/\x1b\[[0-9;]*m/g, ""));

export class CheckSet {
  readonly #running = new Set<Running>();
  readonly #ends: Promise<boolean>[] = [];
  #timer?: ReturnType<typeof setInterval>;

  constructor(
    readonly cpus: number,
    readonly heartbeatMs = 30_000,
  ) {}

  /** The CPUs the running checks hold. */
  get held(): number {
    let n = 0;
    for (const r of this.#running) n += r.holds;
    return n;
  }

  /**
   * Starts the checks at once, under one line that names them. `busy` CPUs are taken by other
   * work that runs meanwhile, such as a build; the running checks hold theirs.
   */
  async start(title: string, checks: readonly Check[], busy = 0): Promise<void> {
    if (checks.length === 0) return;
    const heavy = checks.filter((c) => c.parallel && !c.light).length;
    const free = this.cpus - busy - this.held - (checks.length - heavy);
    const share = Math.max(1, Math.floor(free / Math.max(1, heavy)));
    const list = checks.map((c) => (c.parallel ? `${c.title} (-j ${share})` : c.title)).join(", ");
    const others = busy + this.held > 0 ? `, ${busy + this.held} held by other work` : "";
    await log.print(noteLine(`${title}: ${list} (${checks.length} at a time, ${this.cpus} CPUs${others})`));
    for (const c of checks) {
      const jobs = c.parallel ? share : 1;
      this.#ends.push(this.#run(c, jobs, c.parallel && !c.light ? jobs : 1));
    }
    this.#timer ??= setInterval(() => void this.#heartbeat(), this.heartbeatMs);
  }

  /** Waits for every started check; whether all passed. */
  async finish(): Promise<boolean> {
    const results = await Promise.all(this.#ends);
    this.#ends.length = 0;
    clearInterval(this.#timer);
    this.#timer = undefined;
    return results.every(Boolean);
  }

  /** Runs a check with `jobs` processes at once, holding `holds` CPUs. */
  async #run(check: Check, jobs: number, holds: number): Promise<boolean> {
    const state: Running = { title: check.title, started: Date.now(), holds, progress: "" };
    this.#running.add(state);
    const failures: string[] = [];
    const ctx: CheckContext = {
      jobs,
      print: (text) => {
        for (const line of text.split("\n")) if (isFailure(line)) failures.push(line);
        return log.print(text);
      },
      progress: (text) => void (state.progress = text),
    };
    await log.print(startLine(`${check.title}${jobs > 1 ? ` (-j ${jobs})` : ""}`));
    const { value, cost } = await metered(async () => {
      try {
        return await check.run(ctx);
      } catch (e) {
        return { ok: false, note: e instanceof Error ? e.message : String(e) };
      }
    });
    this.#running.delete(state);
    const again = !value.ok && failures.length > 0 ? `${failures.join("\n")}\n` : "";
    await log.print(endLine(resultLine({ ...value, id: check.id }, cost)) + again);
    return value.ok;
  }

  async #heartbeat(): Promise<void> {
    if (this.#running.size === 0) return;
    const now = Date.now();
    const each = [...this.#running].map((r) => {
      const how = r.progress ? `, ${r.progress}` : "";
      return `${r.title} (${span(now - r.started)}${how})`;
    });
    await log.print(noteLine(`running: ${each.join(", ")}`));
  }
}
