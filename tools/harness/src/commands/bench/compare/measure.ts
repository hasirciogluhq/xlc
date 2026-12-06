// One bench/cmp program in three languages: each built several times with its release settings,
// then each case run in a process of its own, so that its CPU time and peak memory are its own.
// Everything is kept: the statistics and every sample, of the builds, the processes and the
// usage each case reports itself.
import { join } from "pathe";
import { rustc, type Xlc } from "../../../lib/cmd";
import { size } from "../../../lib/fs";
import { host } from "../../../lib/host";
import { type Stats, stats, type Usage } from "../../../lib/metrics";
import { capture, type CapturedResult } from "../../../lib/process";
import { type Case, parseCases } from "../programs/measure";
import type { BenchProgram as CmpProgram } from "../shared/discover";
import { goBuilds, isSeries, measure, measureEach, type Series } from "../shared/measure";

export const LANGS = ["xl", "rs", "go"] as const;
export type Lang = (typeof LANGS)[number];

/** The statistics of every field of a series of process usages. */
export interface UsageStats {
  wallMs: Stats;
  cpuMs: Stats;
  userMs: Stats;
  systemMs: Stats;
  maxRss: Stats;
  ctxVoluntary: Stats;
  ctxInvoluntary: Stats;
  opsIn: Stats;
  opsOut: Stats;
  samples: Usage[];
}

export function usageStats(samples: readonly Usage[]): UsageStats {
  const of = (f: (u: Usage) => number | undefined) => stats(samples.map((u) => f(u) ?? 0));
  return {
    wallMs: of((u) => u.wallMs),
    cpuMs: of((u) => u.userMs + u.systemMs),
    userMs: of((u) => u.userMs),
    systemMs: of((u) => u.systemMs),
    maxRss: of((u) => u.maxRss),
    ctxVoluntary: of((u) => u.ctxVoluntary),
    ctxInvoluntary: of((u) => u.ctxInvoluntary),
    opsIn: of((u) => u.opsIn),
    opsOut: of((u) => u.opsOut),
    samples: [...samples],
  };
}

/** One case of one language, run alone. */
export interface CaseRun {
  sum: string;
  /** The time the program measured itself, in milliseconds, and every sample. */
  ms: Stats;
  samples: number[];
  /** What the program measured the process used during the case (cpu_ns, rss_grow, ...). */
  fields: Case["fields"];
  /** The whole process of the case: its setup, the case and the start and exit of the runtime. */
  process: UsageStats;
}

/** One xlc stage or optimization pass of `--time-passes`. */
export interface Pass {
  name: string;
  ms: number;
  /** The bodies an optimization pass changed. */
  changed?: number;
}

export interface LangResult {
  /** The compiler: wall time, CPU time and peak memory of each build. */
  build: UsageStats;
  /** xlc only: the stages and passes of one more build with `--time-passes`. */
  passes?: Pass[];
  binary: number;
  /** The size after `strip`, 0 without a strip tool. */
  stripped: number;
  /** The size of each segment and section of the binary, by `size`. */
  sections: Record<string, number>;
  /** One run of every case in one process. */
  whole: UsageStats;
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

const xlArgv = (p: CmpProgram, bin: string, s: CmpSetup, extra: string[] = []) =>
  s.xlc.compileArgv(p.xl, { flags: [...s.stdFlags, "-O3", ...extra], out: bin });

/** The release build command lines of one language: one per measured build. */
async function builds(p: CmpProgram, lang: Lang, bin: string, s: CmpSetup): Promise<string[][]> {
  if (lang === "go") return goBuilds(s.go!, p.go!, bin, s.dir, s.buildRuns);
  const argv =
    lang === "xl" ? xlArgv(p, bin, s) : [...rustc.argv(s.rustc!, p.rs!, bin).filter((a) => a !== "-O"), "-C", "opt-level=3"];
  return Array.from({ length: s.buildRuns }, () => argv);
}

async function buildSeries(p: CmpProgram, lang: Lang, bin: string, s: CmpSetup): Promise<Series> {
  const r = await measureEach(await builds(p, lang, bin, s), { label: `${p.name} (${lang} build)`, cwd: s.dir });
  if (!isSeries(r)) throw new CmpFailure(p.name, `${lang} build`, r);
  return r;
}

const PASS = /^\s+([\w/.-]+)\s+([\d.]+) ms(?:\s+\((\d+) bodies changed\))?$/;

/** The stages and passes of one xlc build with `--time-passes` (printed on stderr). */
async function xlPasses(p: CmpProgram, s: CmpSetup): Promise<Pass[]> {
  const r = await capture(xlArgv(p, join(s.dir, "passes.bin"), s, ["--time-passes"]), {
    cwd: s.dir,
    label: `${p.name} (xl --time-passes)`,
  });
  if (r.code !== 0) throw new CmpFailure(p.name, "xl build --time-passes", r);
  return r.output.split("\n").flatMap((line) => {
    const m = PASS.exec(line);
    if (!m) return [];
    const pass: Pass = { name: m[1]!, ms: Number(m[2]) };
    if (m[3] !== undefined) pass.changed = Number(m[3]);
    return [pass];
  });
}

/** The size of `bin` after `strip`, 0 when there is no strip tool or it fails. */
async function strippedSize(bin: string): Promise<number> {
  const strip = Bun.which("strip");
  if (!strip || host.exe !== "") return 0;
  const out = `${bin}.stripped`;
  const r = await capture([strip, "-o", out, bin]);
  return r.code === 0 ? size(out) : 0;
}

/**
 * The segments and sections of `bin` in bytes: `size -m` on macOS (`__TEXT` and `__TEXT,__text`),
 * `size -A` elsewhere (`.text`). Empty without a size tool.
 */
async function sections(bin: string): Promise<Record<string, number>> {
  const tool = Bun.which("size");
  if (!tool || host.exe !== "") return {};
  const mac = process.platform === "darwin";
  const r = await capture([tool, mac ? "-m" : "-A", bin]);
  if (r.code !== 0) return {};
  const out: Record<string, number> = {};
  let segment = "";
  for (const line of r.stdout.split("\n")) {
    if (mac) {
      const seg = /^Segment (\S+): (\d+)/.exec(line);
      const sect = /^\s+Section (\S+): (\d+)/.exec(line);
      if (seg) {
        segment = seg[1]!;
        if (segment !== "__PAGEZERO") out[segment] = Number(seg[2]);
      } else if (sect) out[`${segment},${sect[1]}`] = Number(sect[2]);
    } else {
      const m = /^(\.\S+)\s+(\d+)\s+\d+/.exec(line);
      if (m) out[m[1]!] = Number(m[2]);
    }
  }
  return out;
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
    cases.set(name, { sum: k.sum, ms: k.ms, samples: k.samples, fields: k.fields, process: usageStats(r.samples) });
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
    const result: LangResult = {
      build: usageStats(build.samples),
      binary: await size(bin),
      stripped: await strippedSize(bin),
      sections: await sections(bin),
      whole: usageStats([whole.usage]),
      cases: await runCases(p, lang, bin, names, s),
    };
    if (lang === "xl") result.passes = await xlPasses(p, s);
    langs[lang] = result;
  }
  const differ = names.filter((n) => {
    const sums = new Set(LANGS.flatMap((l) => (langs[l] ? [langs[l]!.cases.get(n)!.sum] : [])));
    return sums.size > 1;
  });
  return { name: p.name, cases: names, langs, differ };
}
