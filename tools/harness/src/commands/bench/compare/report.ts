// The tables of `bench compare`: as text for the terminal, or as Markdown; and the JSON of a run.
import { style, table } from "../../../lib/output";
import { type CaseRun, type CmpResult, LANGS, type Lang, type LangResult } from "./measure";

const ms = (n: number | undefined): string => (n === undefined ? "-" : n < 10 ? n.toFixed(2) : n.toFixed(1));
const mib = (n: number | undefined): string => (n === undefined ? "-" : (n / 1048576).toFixed(1));
const kib = (n: number | undefined): string => (n ? (n / 1024).toFixed(0) : "-");
const count = (n: number | undefined): string => (n === undefined ? "-" : String(Math.round(n)));
const ratio = (a: number | undefined, b: number | undefined): string =>
  a !== undefined && b ? `${(a / b).toFixed(2)}x` : "-";

export interface Tables {
  title: string;
  head: string[];
  rows: string[][];
}

const TWINS = LANGS.filter((l) => l !== "xl");
const perLang = (name: string) => LANGS.map((l) => `${l} ${name}`);

/** One row per program: the compiler's wall time, CPU time and peak memory over the builds. */
export function buildTable(results: readonly CmpResult[]): Tables {
  const of = (r: CmpResult, f: (l: LangResult) => string) => LANGS.map((l) => (r.langs[l] ? f(r.langs[l]!) : "-"));
  return {
    title: "Build (median of the builds; the compiler's process)",
    head: ["program", ...perLang("build ms"), ...perLang("build cpu ms"), ...perLang("compiler peak MiB")],
    rows: results.map((r) => [
      r.name,
      ...of(r, (l) => ms(l.build?.wallMs.median)),
      ...of(r, (l) => ms(l.build?.cpuMs.median)),
      ...of(r, (l) => mib(l.build?.maxRss.max)),
    ]),
  };
}

/** The machine code of a binary: __TEXT,__text on macOS, .text elsewhere. */
const code = (l: LangResult) => l.sections["__TEXT,__text"] ?? l.sections[".text"];
/** The writable and constant data: the __DATA and __DATA_CONST segments, or .data, .rodata, .bss. */
const data = (l: LangResult) => {
  const keys = ["__DATA", "__DATA_CONST", ".data", ".rodata", ".bss"];
  const n = keys.reduce((s, k) => s + (l.sections[k] ?? 0), 0);
  return n || undefined;
};

/** One row per program: the binary, stripped, its code and its data. */
export function binaryTable(results: readonly CmpResult[]): Tables {
  const of = (r: CmpResult, f: (l: LangResult) => number | undefined) =>
    LANGS.map((l) => (r.langs[l] ? kib(f(r.langs[l]!)) : "-"));
  return {
    title: "Binary (KiB)",
    head: ["program", ...perLang("binary"), ...perLang("stripped"), ...perLang("code"), ...perLang("data")],
    rows: results.map((r) => [
      r.name,
      ...of(r, (l) => l.binary),
      ...of(r, (l) => l.stripped),
      ...of(r, code),
      ...of(r, data),
    ]),
  };
}

const STAGES = ["load", "sema", "hir", "mir", "analysis", "opt", "codegen", "link", "total"];

/** One row per program: the stages of xlc (`--time-passes`), in milliseconds. */
export function passesTable(results: readonly CmpResult[]): Tables {
  return {
    title: "xlc stages (ms, one build with --time-passes)",
    head: ["program", ...STAGES],
    rows: results.map((r) => {
      const passes = r.langs.xl?.passes ?? [];
      return [r.name, ...STAGES.map((st) => ms(passes.find((p) => p.name === st)?.ms))];
    }),
  };
}

type Cols = (get: (l: Lang) => CaseRun | undefined, r: CmpResult, name: string) => string[];

function caseRows(results: readonly CmpResult[], cols: Cols): string[][] {
  const rows: string[][] = [];
  for (const r of results) {
    for (const name of r.cases) rows.push([`${r.name}/${name}`, ...cols((l) => r.langs[l]?.cases.get(name), r, name)]);
  }
  return rows;
}

const field = (c: CaseRun | undefined, key: string) => c?.fields[key]?.stats.median;
const nsToMs = (n: number | undefined) => (n === undefined ? undefined : n / 1e6);

/** One row per case: the time each program measured itself, and the ratios. */
export function speedTable(results: readonly CmpResult[]): Tables {
  return {
    title: "Case time (ms, measured in the program, median)",
    head: ["case", ...perLang("ms"), ...TWINS.map((l) => `xl / ${l}`), "checksum"],
    rows: caseRows(results, (get, r, name) => [
      ...LANGS.map((l) => ms(get(l)?.ms.median)),
      ...TWINS.map((l) => ratio(get("xl")?.ms.median, get(l)?.ms.median)),
      r.differ.includes(name) ? "DIFFERS" : "same",
    ]),
  };
}

/** One row per case: the wall time of the case against the CPU time the process spent in it. */
export function caseCpuTable(results: readonly CmpResult[]): Tables {
  return {
    title: "Case CPU (ms, measured in the program: wall, CPU = user + system, system)",
    head: ["case", ...LANGS.flatMap((l) => [`${l} ms`, `${l} cpu`, `${l} sys`])],
    rows: caseRows(results, (get) =>
      LANGS.flatMap((l) => [
        ms(get(l)?.ms.median),
        ms(nsToMs(field(get(l), "cpu_ns"))),
        ms(nsToMs(field(get(l), "sys_ns"))),
      ]),
    ),
  };
}

/** One row per case: memory and kernel events during the case. */
export function caseMemoryTable(results: readonly CmpResult[]): Tables {
  const ctx = (c: CaseRun | undefined) => {
    const v = field(c, "nvcsw");
    const i = field(c, "nivcsw");
    return v === undefined || i === undefined ? undefined : v + i;
  };
  return {
    title: "Case memory (measured in the program: peak raised by the case, peak at its end, minor faults, context switches)",
    head: ["case", ...perLang("grow MiB"), ...perLang("peak MiB"), ...perLang("faults"), ...perLang("ctx sw")],
    rows: caseRows(results, (get) => [
      ...LANGS.map((l) => mib(field(get(l), "rss_grow"))),
      ...LANGS.map((l) => mib(field(get(l), "rss_peak"))),
      ...LANGS.map((l) => count(field(get(l), "minflt"))),
      ...LANGS.map((l) => count(ctx(get(l)))),
    ]),
  };
}

/** One row per case run alone: the whole process, setup and runtime start included. */
export function processTable(results: readonly CmpResult[]): Tables {
  return {
    title: "Case process (the whole process of the case: wall, CPU, peak memory)",
    head: ["case", ...perLang("wall ms"), ...perLang("cpu ms"), ...perLang("peak MiB")],
    rows: caseRows(results, (get) => [
      ...LANGS.map((l) => ms(get(l)?.process.wallMs.median)),
      ...LANGS.map((l) => ms(get(l)?.process.cpuMs.median)),
      ...LANGS.map((l) => mib(get(l)?.process.maxRss.max)),
    ]),
  };
}

export function allTables(results: readonly CmpResult[]): Tables[] {
  return [
    buildTable(results),
    binaryTable(results),
    passesTable(results),
    speedTable(results),
    caseCpuTable(results),
    caseMemoryTable(results),
    processTable(results),
  ];
}

export function renderText(t: Tables): string {
  const c = style();
  const rows = t.rows.map((r) => r.map((v) => (v === "DIFFERS" ? c.red(v) : v)));
  return `${c.bold(t.title)}\n${table({ head: t.head, rows })}`;
}

export function renderMarkdown(t: Tables): string {
  const line = (cells: string[]) => `| ${cells.join(" | ")} |`;
  const sep = line(t.head.map((_, i) => (i === 0 ? "---" : "---:")));
  return [`## ${t.title}`, "", line(t.head), sep, ...t.rows.map(line)].join("\n") + "\n";
}

/** The results for --json and --record: every statistic and every sample. */
export function compareJson(results: readonly CmpResult[]): unknown {
  return results.map((r) => ({
    name: r.name,
    cases: r.cases,
    differ: r.differ,
    langs: Object.fromEntries(
      LANGS.filter((l) => r.langs[l]).map((l) => {
        const s = r.langs[l]!;
        return [
          l,
          {
            build: s.build,
            passes: s.passes,
            binary: s.binary,
            stripped: s.stripped,
            sections: s.sections,
            whole: s.whole,
            cases: Object.fromEntries(s.cases),
          },
        ];
      }),
    ),
  }));
}
