// One bench program: built by xlc (and its twins by rustc and go) several times, each binary run
// several times, the case lines of every run read back.
import { join } from "pathe";
import type { Xlc } from "../../../lib/cmd";
import { rustc } from "../../../lib/cmd";
import { size } from "../../../lib/fs";
import { host } from "../../../lib/host";
import { type Stats, stats } from "../../../lib/metrics";
import type { CapturedResult } from "../../../lib/process";
import { goBuilds, isSeries, measure, measureEach, type Series } from "../shared/measure";
import type { BenchProgram } from "../shared/discover";

/** One case of a program: the line `case NAME NANOSECONDS CHECKSUM KEY=VALUE...` (docs/bench.md). */
export interface Case {
  name: string;
  /** The time the program measured, in milliseconds, over the runs. */
  ms: Stats;
  /** That time in every run, in milliseconds. */
  samples: number[];
  /** The checksum of the first run. */
  sum: string;
  /** The KEY=VALUE fields: what the process used during the case (cpu_ns, rss_grow, ...). */
  fields: Record<string, { stats: Stats; samples: number[] }>;
}

export interface Side {
  build: Series;
  /** The size of the binary in bytes. */
  binary: number;
  run: Series;
  cases: Case[];
  /** The stdout of the first run without its case lines. */
  text: string;
}

export interface ProgramResult {
  name: string;
  xlc: Side;
  rust?: Side;
  go?: Side;
  /** Whether every twin printed the same text and checksums as xlc; undefined without a twin. */
  same?: boolean;
}

export interface MeasureSetup {
  xlc: Xlc;
  stdFlags: readonly string[];
  /** rustc, or null for no Rust twins. */
  rustc: string | null;
  /** go, or null for no Go twins. */
  go: string | null;
  dir: string;
  runs: number;
  warmup: number;
  buildRuns: number;
}

export class BenchFailure extends Error {
  constructor(readonly program: string, readonly what: string, readonly result: CapturedResult) {
    super(`${program}: ${what} failed (exit ${result.code})`);
  }
}

const CASE = /^case (\S+) (\d+) (\S+)((?: [a-z_]+=-?\d+)*)$/;

/** The case lines of every run, by name in the order of the first run, and the other text. */
export function parseCases(stdouts: readonly string[]): { cases: Case[]; text: string } {
  const times = new Map<string, number[]>();
  const sums = new Map<string, string>();
  const fields = new Map<string, Map<string, number[]>>();
  for (const out of stdouts) {
    for (const line of out.split("\n")) {
      const m = CASE.exec(line.trim());
      if (!m) continue;
      const [, name, ns, sum, rest] = m as unknown as [string, string, string, string, string];
      if (!times.has(name)) times.set(name, []);
      times.get(name)!.push(Number(ns) / 1e6);
      if (!sums.has(name)) sums.set(name, sum);
      if (!fields.has(name)) fields.set(name, new Map());
      for (const kv of rest.trim().split(" ").filter(Boolean)) {
        const [k, v] = kv.split("=") as [string, string];
        const f = fields.get(name)!;
        if (!f.has(k)) f.set(k, []);
        f.get(k)!.push(Number(v));
      }
    }
  }
  const text = (stdouts[0] ?? "")
    .split("\n")
    .filter((l) => !CASE.test(l.trim()))
    .join("\n")
    .trim();
  const cases = [...times].map(([name, ms]) => {
    const f = fields.get(name)!;
    return {
      name,
      ms: stats(ms),
      samples: ms,
      sum: sums.get(name)!,
      fields: Object.fromEntries([...f].map(([k, v]) => [k, { stats: stats(v), samples: v }])),
    };
  });
  return { cases, text };
}

/** Builds with each of `builds`, then runs the binary. A program runs in `s.dir`, the temp directory. */
async function side(p: BenchProgram, what: string, builds: string[][], bin: string, s: MeasureSetup): Promise<Side> {
  const build = await measureEach(builds, { label: `${p.name} (${what} build)` });
  if (!isSeries(build)) throw new BenchFailure(p.name, `${what} build`, build);
  const run = await measure([bin], { runs: s.runs, warmup: s.warmup, cwd: s.dir, label: `${p.name} (${what})` });
  if (!isSeries(run)) throw new BenchFailure(p.name, `${what} run`, run);
  return { build, binary: await size(bin), run, ...parseCases(run.stdouts) };
}

const times = (n: number, argv: string[]): string[][] => Array.from({ length: n }, () => argv);

/** Same text, and the same case names with the same checksums. */
function sameOutput(a: Side, b: Side): boolean {
  if (a.text !== b.text || a.cases.length !== b.cases.length) return false;
  return a.cases.every((c, i) => c.name === b.cases[i]!.name && c.sum === b.cases[i]!.sum);
}

export async function measureProgram(p: BenchProgram, s: MeasureSetup): Promise<ProgramResult> {
  const stem = p.name.replaceAll("/", "-");
  const xlBin = join(s.dir, `${stem}-xl${host.exe}`);
  // -O2, as `rustc -O` is opt-level 2.
  const xlArgv = s.xlc.compileArgv(p.xl, { flags: [...s.stdFlags, "-O2"], out: xlBin });
  const xlc = await side(p, "xlc", times(s.buildRuns, xlArgv), xlBin, s);
  const result: ProgramResult = { name: p.name, xlc };
  if (p.rs && s.rustc) {
    const rsBin = join(s.dir, `${stem}-rs${host.exe}`);
    result.rust = await side(p, "rustc", times(s.buildRuns, rustc.argv(s.rustc, p.rs, rsBin)), rsBin, s);
  }
  if (p.go && s.go) {
    const goBin = join(s.dir, `${stem}-go${host.exe}`);
    result.go = await side(p, "go", await goBuilds(s.go, p.go, goBin, s.dir, s.buildRuns), goBin, s);
  }
  const twins = [result.rust, result.go].filter((t) => t !== undefined);
  if (twins.length > 0) result.same = twins.every((t) => sameOutput(xlc, t));
  return result;
}
