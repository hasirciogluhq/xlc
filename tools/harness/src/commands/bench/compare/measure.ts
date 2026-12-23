// One bench/cmp program in every language: each built several times in one build mode,
// then each case run in a process of its own, so that its CPU time and peak memory are its own.
// The languages, and a second xlc when there is one, take turns run by run, so that a change of
// the machine's load meets all of them. One program runs at a time; only the twins' builds, each
// of about one thread, run beside each other.
// Everything is kept: the statistics and every sample, of the builds, the processes and the
// usage each case reports itself.
import { join } from "pathe";
import { cc, go, MODE_FLAGS, type Mode, python, rustc, type Xlc } from "../../../lib/cmd";
import { size } from "../../../lib/fs";
import { host } from "../../../lib/host";
import { BUILD_SLOTS, BUILD_THREADS, waitQuiet } from "../../../lib/host/quiet";
import { orderedMap } from "../../../lib/pool";
import { type Stats, stats, type Usage } from "../../../lib/metrics";
import { capture, type CapturedResult } from "../../../lib/process";
import { type Case, parseCases } from "../programs/measure";
import type { BenchProgram as CmpProgram } from "../shared/discover";
import { goBuilds, isSeries, measureEach } from "../shared/measure";

export const LANGS = ["xl", "rs", "go", "c", "cpp", "py"] as const;
export type Lang = (typeof LANGS)[number];
/** The compiler or interpreter of each twin's language on this machine. */
export type Tools = Partial<Record<Exclude<Lang, "xl">, string>>;

const FINDERS: Record<Exclude<Lang, "xl">, () => string | null> = {
  rs: rustc.find,
  go: go.find,
  c: cc.find,
  cpp: cc.findCpp,
  py: python.find,
};

/** The tools of `langs`, and the languages that have none. */
export function findTools(langs: readonly Lang[]): { tools: Tools; missing: Lang[] } {
  const tools: Tools = {};
  const missing: Lang[] = [];
  for (const l of langs) {
    if (l === "xl") continue;
    const tool = FINDERS[l]();
    if (tool) tools[l] = tool;
    else missing.push(l);
  }
  return { tools, missing };
}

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
  /** The compiler: wall time, CPU time and peak memory of each build. None for Python. */
  build?: UsageStats;
  /** xlc only: the stages and passes of one more build with `--time-passes`. */
  passes?: Pass[];
  /** The size of the binary, 0 for Python. */
  binary: number;
  /** The size after `strip`, 0 without a strip tool. */
  stripped: number;
  /** The size of each segment and section of the binary, by `size`. */
  sections: Record<string, number>;
  /** One run of every case in one process. Not for Python, whose cases run once each. */
  whole?: UsageStats;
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
  /** Another xlc, measured in turns with the first. */
  base?: Xlc;
  tools: Tools;
  dir: string;
  runs: number;
  warmup: number;
  /** The runs of each Python case, without a warmup: it is many times slower. */
  pyRuns: number;
  buildRuns: number;
  mode: Mode;
}

export class CmpFailure extends Error {
  constructor(readonly program: string, readonly what: string, readonly result: CapturedResult) {
    super(`${program}: ${what} failed (exit ${result.code})`);
  }
}

async function xlArgv(xlc: Xlc, p: CmpProgram, bin: string, s: CmpSetup, extra: string[] = []): Promise<string[]> {
  // An older compiler has no -j, and one thread.
  const threads = (await xlc.supports("--jobs")) ? ["-j", String(BUILD_THREADS)] : [];
  return xlc.compileArgv(p.xl, { flags: [...s.stdFlags, ...MODE_FLAGS[s.mode].xl, ...threads, ...extra], out: bin });
}

/** The build command lines of a twin: one per measured build. */
async function twinBuilds(p: CmpProgram, lang: Exclude<Lang, "xl" | "py">, bin: string, s: CmpSetup): Promise<string[][]> {
  const tool = s.tools[lang]!;
  const flags = MODE_FLAGS[s.mode][lang];
  if (lang === "go") {
    const builds = await goBuilds(tool, p.go!, bin, s.dir, s.buildRuns);
    return builds.map(([exe, build, ...rest]) => [exe!, build!, ...flags, ...rest]);
  }
  const argv =
    lang === "rs"
      ? [...rustc.argv(tool, p.rs!, bin).filter((a) => a !== "-O"), ...flags]
      : lang === "c"
        ? [tool, ...flags, ...cc.flags, p.c!, "-o", bin]
        : [tool, ...flags, ...cc.cppFlags, p.cpp!, "-o", bin];
  return Array.from({ length: s.buildRuns }, () => argv);
}

const PASS = /^\s+([\w/.-]+)\s+([\d.]+) ms(?:\s+\((\d+) bodies changed\))?$/;

/** The stages and passes of one xlc build with `--time-passes` (printed on stderr). */
async function xlPasses(xlc: Xlc, p: CmpProgram, s: CmpSetup): Promise<Pass[]> {
  const r = await capture(await xlArgv(xlc, p, join(s.dir, "passes.bin"), s, ["--time-passes"]), {
    cwd: s.dir,
    label: `${p.name} (xl --time-passes)`,
  });
  if (r.code !== 0) throw new CmpFailure(p.name, "xlc --time-passes", r);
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

/** One program that runs the cases: a language, or the second xlc. */
interface Side {
  lang: Lang;
  what: string;
  argv: string[];
  result: LangResult;
}

async function buildSide(p: CmpProgram, lang: Lang, s: CmpSetup, xlc?: Xlc): Promise<Side> {
  const what = xlc === s.base && xlc ? "xl base" : lang;
  if (lang === "py") return { lang, what, argv: [s.tools.py!, p.py!], result: { binary: 0, stripped: 0, sections: {}, cases: new Map() } };
  const bin = join(s.dir, `${p.name.replaceAll("/", "-")}-${what.replace(" ", "-")}${host.exe}`);
  const argvs = lang === "xl" ? Array<string[]>(s.buildRuns).fill(await xlArgv(xlc!, p, bin, s)) : await twinBuilds(p, lang, bin, s);
  const build = await measureEach(argvs, { label: `${p.name} (${what} build)`, cwd: s.dir, env: { GOMAXPROCS: "2" } });
  if (!isSeries(build)) throw new CmpFailure(p.name, `${what} build`, build);
  const result: LangResult = {
    build: usageStats(build.samples),
    binary: await size(bin),
    stripped: await strippedSize(bin),
    sections: await sections(bin),
    cases: new Map(),
  };
  if (lang === "xl") result.passes = await xlPasses(xlc!, p, s);
  return { lang, what, argv: [bin], result };
}

/** Every case alone in its process, the sides taking turns. */
async function runCases(p: CmpProgram, sides: readonly Side[], names: readonly string[], s: CmpSetup): Promise<void> {
  for (const [i, name] of names.entries()) {
    const samples = new Map<Side, { usage: Usage; stdout: string }[]>(sides.map((x) => [x, []]));
    for (let run = -s.warmup; run < Math.max(s.runs, s.pyRuns); run++) {
      for (const side of sides) {
        const py = side.lang === "py";
        if (py ? run < 0 || run >= s.pyRuns : run >= s.runs) continue;
        const r = await capture([...side.argv, String(i + 1)], { cwd: s.dir, label: `${p.name}/${name} (${side.what})` });
        if (r.code !== 0) throw new CmpFailure(p.name, `${side.what} case ${name}`, r);
        const printed = parseCases([r.stdout]).cases;
        if (printed.length !== 1 || printed[0]!.name !== name) throw new CmpFailure(p.name, `${side.what} case ${name} (case line)`, r);
        if (run >= 0) samples.get(side)!.push({ usage: r.usage, stdout: r.stdout });
      }
    }
    for (const [side, runs] of samples) {
      const k = parseCases(runs.map((r) => r.stdout)).cases[0]!;
      side.result.cases.set(name, { sum: k.sum, ms: k.ms, samples: k.samples, fields: k.fields, process: usageStats(runs.map((r) => r.usage)) });
    }
  }
}

/** The result of `xlc`, and that of `base` beside the same twins. */
export async function measureCmp(p: CmpProgram, s: CmpSetup): Promise<{ result: CmpResult; base?: CmpResult }> {
  const base = s.base ? await buildSide(p, "xl", s, s.base) : undefined;
  const xl = await buildSide(p, "xl", s, s.xlc);
  const others = LANGS.filter((l) => l !== "xl" && p[l] && s.tools[l]);
  const twins = await orderedMap(others, BUILD_SLOTS, (lang) => buildSide(p, lang, s));
  const sides = [...(base ? [base] : []), xl, ...twins];
  let names: string[] = [];
  for (const side of [xl, ...sides.filter((x) => x !== xl)]) {
    if (side.lang === "py") continue;
    // One run of every case tells the case names and their order.
    const whole = await capture(side.argv, { cwd: s.dir, label: `${p.name} (${side.what})` });
    if (whole.code !== 0) throw new CmpFailure(p.name, `${side.what} run`, whole);
    const listed = parseCases([whole.stdout]).cases.map((c) => c.name);
    if (side === xl) names = listed;
    else if (listed.join(" ") !== names.join(" ")) throw new CmpFailure(p.name, `${side.what} case names`, whole);
    side.result.whole = usageStats([whole.usage]);
  }
  await waitQuiet();
  await runCases(p, sides, names, s);
  const differ = names.filter((n) => new Set(sides.map((x) => x.result.cases.get(n)!.sum)).size > 1);
  const of = (x: Side): CmpResult => ({
    name: p.name,
    cases: names,
    langs: Object.fromEntries([x, ...twins].map((y) => [y.lang, y.result])),
    differ,
  });
  return { result: of(xl), base: base && of(base) };
}

/** A case is unsteady when its middle run is this much over its best one. */
const UNSTEADY = 1.15;

/** The unsteady share of the cases of the compiled languages, those that ran more than once. */
export function noise(results: readonly CmpResult[]): number {
  const all = results.flatMap((r) => LANGS.flatMap((l) => (l === "py" ? [] : [...(r.langs[l]?.cases.values() ?? [])]))).filter((c) => c.ms.n > 1);
  return all.length ? all.filter((c) => c.ms.median > c.ms.min * UNSTEADY).length / all.length : 0;
}
