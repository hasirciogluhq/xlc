// Runs one command several times and measures it.
import { cpuMs, type Stats, stats, type Usage } from "../../../lib/metrics";
import { capture, type CapturedResult, type SpawnOptions } from "../../../lib/process";

export interface Series {
  /** Every measured run (the warmup runs not counted). */
  samples: Usage[];
  wall: Stats;
  cpu: Stats;
  user: Stats;
  system: Stats;
  /** The highest peak RSS of the runs. */
  maxRss: number;
  /** The first run, kept for its output. */
  first: CapturedResult;
  /** The stdout of every measured run. */
  stdouts: string[];
}

export interface SeriesOptions extends SpawnOptions {
  runs: number;
  warmup: number;
}

/** Runs `argv` `warmup` times unmeasured, then `runs` times; stops at the first failure. */
export async function measure(argv: readonly string[], { runs, warmup, ...spawn }: SeriesOptions): Promise<Series | CapturedResult> {
  let first: CapturedResult | undefined;
  const samples: Usage[] = [];
  const stdouts: string[] = [];
  for (let i = 0; i < warmup + runs; i++) {
    const r = await capture(argv, spawn);
    if (r.code !== 0) return r;
    first ??= r;
    if (i >= warmup) {
      samples.push(r.usage);
      stdouts.push(r.stdout);
    }
  }
  return {
    samples,
    wall: stats(samples.map((s) => s.wallMs)),
    cpu: stats(samples.map(cpuMs)),
    user: stats(samples.map((s) => s.userMs)),
    system: stats(samples.map((s) => s.systemMs)),
    maxRss: Math.max(...samples.map((s) => s.maxRss)),
    first: first!,
    stdouts,
  };
}

export const isSeries = (r: Series | CapturedResult): r is Series => "samples" in r;
