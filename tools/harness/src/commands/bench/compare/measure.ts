// One bench/cmp program in three languages: each built several times with its release settings,
// then each case run in a process of its own, so that its CPU time and peak memory are its own.
import { join } from "pathe";
import { rustc, type Xlc } from "../../../lib/cmd";
import { size } from "../../../lib/fs";
import { host } from "../../../lib/host";
import type { Stats } from "../../../lib/metrics";
import { capture, type CapturedResult } from "../../../lib/process";
import { parseCases } from "../programs/measure";
import { goBuilds, isSeries, measure, measureEach, type Series } from "../shared/measure";
import type { BenchProgram as CmpProgram } from "../shared/discover";

export const LANGS = ["xl", "rs", "go"] as const;
export type Lang = (typeof LANGS)[number];

/** One case of one language, run alone. */
export interface CaseRun {
  /** The time the program measured itself, in milliseconds. */
  ms: Stats;
  /** The process: wall time, CPU time (user + system), peak resident set of the runs. */
  wall: Stats;
  cpu: Stats;
  maxRss: number;
  sum: string;
}

export interface LangResult {
  build: Series;
  binary: number;
  /** The size after `strip`, 0 without a strip tool. */
  stripped: number;
  cases: Map<string, CaseRun>;
}

export interface CmpResult {
  name: string;
  /** The case names, in the order the xl program prints them. */
  cases: string[];
  langs: Partial<Record<Lang, LangResult>>;
  /** The cases whose checksum differs between the languages. */
  differ: string[];
}

export interface CmpSetup {
  xlc: Xlc;
  stdFlags: readonly string[];
  rustc: string | null;
  go: string | null;
  dir: string;
  runs: number;
  warmup: number;
  buildRuns: number;
}

export class CmpFailure extends Error {
  constructor(readonly program: string, readonly what: string, readonly result: CapturedResult) {
    super(`${program}: ${what} failed (exit ${result.code})`);
  }
}

/** The release build command lines of one language: one per measured build. */
async function builds(p: CmpProgram, lang: Lang, bin: string, s: CmpSetup): Promise<string[][]> {
  if (lang === "go") return goBuilds(s.go!, p.go!, bin, s.dir, s.buildRuns);
  const argv =
    lang === "xl"
      ? s.xlc.compileArgv(p.xl, { flags: [...s.stdFlags, "-O3"], out: bin })
      : [...rustc.argv(s.rustc!, p.rs!, bin).filter((a) => a !== "-O"), "-C", "opt-level=3"];
  return Array.from({ length: s.buildRuns }, () => argv);
}

async function buildSeries(p: CmpProgram, lang: Lang, bin: string, s: CmpSetup): Promise<Series> {
  const r = await measureEach(await builds(p, lang, bin, s), { label: `${p.name} (${lang} build)`, cwd: s.dir });
  if (!isSeries(r)) throw new CmpFailure(p.name, `${lang} build`, r);
  return r;
}

/** The size of `bin` after `strip`, 0 when there is no strip tool or it fails. */
async function strippedSize(bin: string): Promise<number> {
  const strip = Bun.which("strip");
  if (!strip || host.exe !== "") return 0;
  const out = `${bin}.stripped`;
  const r = await capture([strip, "-o", out, bin]);
  return r.code === 0 ? size(out) : 0;
}

async function runCases(p: CmpProgram, lang: Lang, bin: string, names: readonly string[], s: CmpSetup) {
  const cases = new Map<string, CaseRun>();
  for (const [i, name] of names.entries()) {
    const r = await measure([bin, String(i + 1)], {
      runs: s.runs,
      warmup: s.warmup,
      cwd: s.dir,
      label: `${p.name}/${name} (${lang})`,
    });
    if (!isSeries(r)) throw new CmpFailure(p.name, `${lang} case ${name}`, r);
    const parsed = parseCases(r.stdouts).cases;
    const k = parsed.find((c) => c.name === name);
    if (!k || parsed.length !== 1) throw new CmpFailure(p.name, `${lang} case ${name} (case line)`, r.first);
    cases.set(name, { ms: k.ms, wall: r.wall, cpu: r.cpu, maxRss: r.maxRss, sum: k.sum });
  }
  return cases;
}

export async function measureCmp(p: CmpProgram, s: CmpSetup): Promise<CmpResult> {
  const stem = p.name.replaceAll("/", "-");
  const langs: Partial<Record<Lang, LangResult>> = {};
  let names: string[] = [];
  for (const lang of LANGS) {
    if (lang === "rs" && (!p.rs || !s.rustc)) continue;
    if (lang === "go" && (!p.go || !s.go)) continue;
    const bin = join(s.dir, `${stem}-${lang}${host.exe}`);
    const build = await buildSeries(p, lang, bin, s);
    // One run of every case tells the case names and their order.
    const whole = await capture([bin], { cwd: s.dir, label: `${p.name} (${lang})` });
    if (whole.code !== 0) throw new CmpFailure(p.name, `${lang} run`, whole);
    const listed = parseCases([whole.stdout]).cases.map((c) => c.name);
    if (lang === "xl") names = listed;
    else if (listed.join(" ") !== names.join(" ")) throw new CmpFailure(p.name, `${lang} case names`, whole);
    langs[lang] = {
      build,
      binary: await size(bin),
      stripped: await strippedSize(bin),
      cases: await runCases(p, lang, bin, names, s),
    };
  }
  const differ = names.filter((n) => {
    const sums = new Set(LANGS.flatMap((l) => (langs[l] ? [langs[l]!.cases.get(n)!.sum] : [])));
    return sums.size > 1;
  });
  return { name: p.name, cases: names, langs, differ };
}
