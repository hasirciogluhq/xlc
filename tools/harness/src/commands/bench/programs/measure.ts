// One bench program: built by xlc (and its twin by rustc), each binary run and measured.
import { join } from "pathe";
import type { Xlc } from "../../../lib/cmd";
import { rustc } from "../../../lib/cmd";
import { host } from "../../../lib/host";
import type { Usage } from "../../../lib/metrics";
import type { CapturedResult } from "../../../lib/process";
import { isSeries, measure, type Series } from "../shared/measure";
import type { BenchProgram } from "./discover";

export interface Side {
  build: Usage;
  run: Series;
}

export interface ProgramResult {
  name: string;
  xlc: Side;
  rust?: Side;
  /** Whether both printed the same; undefined without a twin. */
  same?: boolean;
}

export interface MeasureSetup {
  xlc: Xlc;
  stdFlags: readonly string[];
  /** rustc, or null for no twins. */
  rustc: string | null;
  dir: string;
  runs: number;
  warmup: number;
}

export class BenchFailure extends Error {
  constructor(readonly program: string, readonly what: string, readonly result: CapturedResult) {
    super(`${program}: ${what} failed (exit ${result.code})`);
  }
}

async function side(name: string, build: () => Promise<CapturedResult>, bin: string, s: MeasureSetup, what: string): Promise<Side> {
  const b = await build();
  if (b.code !== 0) throw new BenchFailure(name, `${what} build`, b);
  const run = await measure([bin], { runs: s.runs, warmup: s.warmup, label: `${name} (${what})` });
  if (!isSeries(run)) throw new BenchFailure(name, `${what} run`, run);
  return { build: b.usage, run };
}

export async function measureProgram(p: BenchProgram, s: MeasureSetup): Promise<ProgramResult> {
  const xlBin = join(s.dir, `${p.name}-xl${host.exe}`);
  const xlc = await side(p.name, () => s.xlc.compile(p.xl, { flags: s.stdFlags, out: xlBin }), xlBin, s, "xlc");
  if (!p.rs || !s.rustc) return { name: p.name, xlc };
  const rsBin = join(s.dir, `${p.name}-rs${host.exe}`);
  const rust = await side(p.name, () => rustc.compile(s.rustc!, p.rs!, rsBin), rsBin, s, "rustc");
  return { name: p.name, xlc, rust, same: xlc.run.first.stdout.trim() === rust.run.first.stdout.trim() };
}
