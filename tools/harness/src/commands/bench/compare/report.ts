// The tables of `bench compare`: as text for the terminal, or as Markdown.
import { style, table } from "../../../lib/output";
import { type CaseRun, type CmpResult, LANGS, type Lang, type LangResult } from "./measure";

const ms = (n: number | undefined): string => (n === undefined ? "-" : n < 10 ? n.toFixed(2) : n.toFixed(1));
const mib = (n: number | undefined): string => (n ? (n / 1048576).toFixed(1) : "-");
const kib = (n: number | undefined): string => (n ? (n / 1024).toFixed(0) : "-");
const ratio = (a: number | undefined, b: number | undefined): string =>
  a !== undefined && b ? `${(a / b).toFixed(2)}x` : "-";

export interface Tables {
  head: string[];
  rows: string[][];
}

/** One row per program: build time, binary size, stripped size. */
export function programTable(results: readonly CmpResult[]): Tables {
  const per = (f: (l: LangResult | undefined) => string) => (r: CmpResult) => LANGS.map((l) => f(r.langs[l]));
  return {
    head: [
      "program",
      ...LANGS.map((l) => `${l} build ms`),
      ...LANGS.map((l) => `${l} binary KiB`),
      ...LANGS.map((l) => `${l} stripped KiB`),
    ],
    rows: results.map((r) => [
      r.name,
      ...per((l) => ms(l?.build.wall.median))(r),
      ...per((l) => kib(l?.binary))(r),
      ...per((l) => kib(l?.stripped))(r),
    ]),
  };
}

type Cols = (get: (l: Lang) => CaseRun | undefined, r: CmpResult, name: string) => string[];

function caseRows(results: readonly CmpResult[], cols: Cols): string[][] {
  const rows: string[][] = [];
  for (const r of results) {
    for (const name of r.cases) {
      rows.push([`${r.name}/${name}`, ...cols((l) => r.langs[l]?.cases.get(name), r, name)]);
    }
  }
  return rows;
}

/** One row per case: the time each program measured itself, and the ratios. */
export function speedTable(results: readonly CmpResult[]): Tables {
  return {
    head: ["case", "xl ms", "rs ms", "go ms", "xl / rs", "xl / go", "checksum"],
    rows: caseRows(results, (get, r, name) => [
      ...LANGS.map((l) => ms(get(l)?.ms.median)),
      ratio(get("xl")?.ms.median, get("rs")?.ms.median),
      ratio(get("xl")?.ms.median, get("go")?.ms.median),
      r.differ.includes(name) ? "DIFFERS" : "same",
    ]),
  };
}

/** One row per case run alone: process wall time, CPU time, peak memory. */
export function processTable(results: readonly CmpResult[]): Tables {
  return {
    head: [
      "case",
      ...LANGS.map((l) => `${l} wall ms`),
      ...LANGS.map((l) => `${l} cpu ms`),
      ...LANGS.map((l) => `${l} peak MiB`),
    ],
    rows: caseRows(results, (get) => [
      ...LANGS.map((l) => ms(get(l)?.wall.median)),
      ...LANGS.map((l) => ms(get(l)?.cpu.median)),
      ...LANGS.map((l) => mib(get(l)?.maxRss)),
    ]),
  };
}

export function renderText(t: Tables): string {
  const c = style();
  return table({ head: t.head, rows: t.rows.map((r) => r.map((v) => (v === "DIFFERS" ? c.red(v) : v))) });
}

export function renderMarkdown(t: Tables): string {
  const line = (cells: string[]) => `| ${cells.join(" | ")} |`;
  return [line(t.head), line(t.head.map((_, i) => (i === 0 ? "---" : "---:"))), ...t.rows.map(line)].join("\n") + "\n";
}

/** The results for --json: numbers only. */
export function compareJson(results: readonly CmpResult[]): unknown {
  return results.map((r) => ({
    name: r.name,
    differ: r.differ,
    langs: Object.fromEntries(
      LANGS.filter((l) => r.langs[l]).map((l) => {
        const s = r.langs[l]!;
        return [
          l,
          {
            build: { wall: s.build.wall, cpu: s.build.cpu, maxRss: s.build.maxRss },
            binary: s.binary,
            stripped: s.stripped,
            cases: Object.fromEntries(s.cases),
          },
        ];
      }),
    ),
  }));
}
