// Runs one command several times and measures it.
import { basename, dirname, join } from "pathe";
import { go } from "../../../lib/cmd";
import { mkdirs, readText, write } from "../../../lib/fs";
import { repo } from "../../../lib/paths";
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

/** Runs each command line of `argvs` once, measured; stops at the first failure. */
export async function measureEach(argvs: readonly (readonly string[])[], spawn: SpawnOptions): Promise<Series | CapturedResult> {
  const one: Series[] = [];
  for (const argv of argvs) {
    const r = await measure(argv, { runs: 1, warmup: 0, ...spawn });
    if (!isSeries(r)) return r;
    one.push(r);
  }
  const samples = one.flatMap((r) => r.samples);
  return {
    samples,
    wall: stats(samples.map((s) => s.wallMs)),
    cpu: stats(samples.map(cpuMs)),
    user: stats(samples.map((s) => s.userMs)),
    system: stats(samples.map((s) => s.systemMs)),
    maxRss: Math.max(...samples.map((s) => s.maxRss)),
    first: one[0]!.first,
    stdouts: one.flatMap((r) => r.stdouts),
  };
}

/**
 * `runs` command lines that build the Go program `file`, with bench/lib/bench/bench.go in its
 * package, into `out`. Go keeps a cache of what it compiled; each build gets a copy of the source
 * in `dir` with its own last line, so the program is compiled again every time while the
 * standard library stays cached, as it is for rustc.
 */
export async function goBuilds(goPath: string, file: string, out: string, dir: string, runs: number): Promise<string[][]> {
  const all: string[][] = [];
  const lib = await readText(repo.path("bench", "lib", "bench", "bench.go"));
  for (let i = 0; i < runs; i++) {
    const src = join(dir, "go", `${basename(file, ".go")}-${crypto.randomUUID().slice(0, 8)}`, "main.go");
    const shared = join(dirname(src), "bench.go");
    await mkdirs(dirname(src));
    await write(src, `${await readText(file)}\n// build ${i}\n`);
    await write(shared, lib);
    all.push(go.argv(goPath, [src, shared], out));
  }
  return all;
}
