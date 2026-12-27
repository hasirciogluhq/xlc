// The tables of `bench compare`: a summary, then one table per measurement, none wider than
// MAX_COLUMNS; as text for the terminal, or as Markdown; and the JSON of a run.
import { style, table } from "../../../lib/output";
import { type CaseRun, type CmpResult, LANGS, type Lang, type LangResult } from "./measure";

const ms = (n: number | undefined): string => (n === undefined ? "-" : n < 10 ? n.toFixed(2) : n.toFixed(1));
const mib = (n: number | undefined): string => (n === undefined ? "-" : (n / 1048576).toFixed(1));
const kib = (n: number | undefined): string => (n ? (n / 1024).toFixed(0) : "-");
const count = (n: number | undefined): string => (n === undefined ? "-" : String(Math.round(n)));
const times = (n: number | undefined): string => (n === undefined ? "-" : `${n.toFixed(2)}x`);
const over = (a: number | undefined, b: number | undefined): number | undefined => (a && b ? a / b : undefined);
const ratio = (a: number | undefined, b: number | undefined): string =>
  a !== undefined && b ? times(a / b) : "-";

export interface Tables {
  title: string;
  head: string[];
  rows: string[][];
}

const TWINS = LANGS.filter((l) => l !== "xl");

/** No table is wider than this: a wider one breaks in a Markdown preview. */
export const MAX_COLUMNS = 7;
/** A case is slower than a twin when its ratio is over this. */
const SLOWER = 1.05;
const WORST_CASES = 5;

interface CaseOf {
  name: string;
  get: (l: Lang) => CaseRun | undefined;
  differs: boolean;
}

function allCases(results: readonly CmpResult[]): CaseOf[] {
  return results.flatMap((r) =>
    r.cases.map((name) => ({
      name: `${r.name}/${name}`,
      get: (l: Lang) => r.langs[l]?.cases.get(name),
      differs: r.differ.includes(name),
    })),
  );
}

/** One measurement of every program, a column per language. */
function programTable(results: readonly CmpResult[], title: string, cell: (l: LangResult) => string): Tables {
  return {
    title,
    head: ["program", ...LANGS],
    rows: results.map((r) => [r.name, ...LANGS.map((l) => (r.langs[l] ? cell(r.langs[l]!) : "-"))]),
  };
}

/** One measurement of every case, a column per language. */
function caseTable(results: readonly CmpResult[], title: string, cell: (c: CaseRun | undefined) => string): Tables {
  return {
    title,
    head: ["case", ...LANGS],
    rows: allCases(results).map((c) => [c.name, ...LANGS.map((l) => cell(c.get(l)))]),
  };
}

const geomean = (v: readonly number[]): number | undefined =>
  v.length ? Math.exp(v.reduce((s, x) => s + Math.log(x), 0) / v.length) : undefined;
const defined = (v: readonly (number | undefined)[]): number[] => v.filter((x) => x !== undefined);

/** xl against each twin: the geometric means of xl over the twin, and the worst case. */
function headlineTable(results: readonly CmpResult[]): Tables {
  const cases = allCases(results);
  const programs = (l: Lang, of: (x: LangResult) => number | undefined) =>
    geomean(defined(results.map((r) => {
      const [x, y] = [r.langs.xl, r.langs[l]];
      return x && y ? over(of(x), of(y)) : undefined;
    })));
  const rows = TWINS.flatMap((l) => {
    const both = cases.flatMap((c) => {
      const v = over(c.get("xl")?.ms.median, c.get(l)?.ms.median);
      return v === undefined ? [] : [{ name: c.name, v }];
    });
    if (both.length === 0) return [];
    const worst = both.reduce((a, b) => (b.v > a.v ? b : a));
    return [[
      l,
      times(geomean(both.map((x) => x.v))),
      `${both.filter((x) => x.v > SLOWER).length}/${both.length}`,
      `${worst.name} ${times(worst.v)}`,
      times(programs(l, (x) => x.build?.wallMs.median)),
      times(programs(l, (x) => x.build?.maxRss.max)),
      times(programs(l, (x) => x.binary)),
    ]];
  });
  return {
    title: "Summary: xl / other language (geometric means; under 1.00x xl is faster or smaller)",
    head: ["xl against", "case time", "cases slower >5%", "worst case", "build time", "compiler peak", "binary"],
    rows,
  };
}

/** The cases in which xl is furthest behind the fastest twin. */
function worstTable(results: readonly CmpResult[]): Tables {
  const behind = allCases(results).flatMap((c) => {
    const x = c.get("xl")?.ms.median;
    const twins = TWINS.flatMap((l) => {
      const t = c.get(l)?.ms.median;
      return t ? [{ l, t }] : [];
    });
    if (x === undefined || twins.length === 0) return [];
    const best = twins.reduce((a, b) => (b.t < a.t ? b : a));
    return x > best.t ? [{ name: c.name, x, best, v: x / best.t }] : [];
  });
  return {
    title: "Summary: worst cases, xl against the fastest other language (ms)",
    head: ["case", "xl ms", "fastest other", "its ms", "xl / it"],
    rows: behind
      .sort((a, b) => b.v - a.v)
      .slice(0, WORST_CASES)
      .map((w) => [w.name, ms(w.x), w.best.l, ms(w.best.t), times(w.v)]),
  };
}

/** The compiler's wall time, CPU time and peak memory over the builds. */
function buildTables(results: readonly CmpResult[]): Tables[] {
  return [
    programTable(results, "Build time (ms, median of the builds)", (l) => ms(l.build?.wallMs.median)),
    programTable(results, "Build CPU time (ms, the compiler's process, median)", (l) => ms(l.build?.cpuMs.median)),
    programTable(results, "Compiler peak memory (MiB)", (l) => mib(l.build?.maxRss.max)),
  ];
}

/** The machine code of a binary: __TEXT,__text on macOS, .text elsewhere. */
const code = (l: LangResult) => l.sections["__TEXT,__text"] ?? l.sections[".text"];
/** The writable and constant data: the __DATA and __DATA_CONST segments, or .data, .rodata, .bss. */
const data = (l: LangResult) => {
  const keys = ["__DATA", "__DATA_CONST", ".data", ".rodata", ".bss"];
  const n = keys.reduce((s, k) => s + (l.sections[k] ?? 0), 0);
  return n || undefined;
};

/** The binary, stripped, its code and its data. */
function binaryTables(results: readonly CmpResult[]): Tables[] {
  return [
    programTable(results, "Binary size (KiB)", (l) => kib(l.binary)),
    programTable(results, "Stripped binary size (KiB)", (l) => kib(l.stripped)),
    programTable(results, "Machine code size (KiB)", (l) => kib(code(l))),
    programTable(results, "Data size (KiB)", (l) => kib(data(l))),
  ];
}

const STAGES = ["load", "sema", "hir", "mir", "analysis", "opt", "codegen", "link", "total"];

/** One row per program: the stages of xlc (`--time-passes`), in milliseconds. */
function passesTable(results: readonly CmpResult[]): Tables {
  return {
    title: "xlc stages (ms, one build with --time-passes)",
    head: ["program", ...STAGES],
    rows: results.map((r) => {
      const passes = r.langs.xl?.passes ?? [];
      return [r.name, ...STAGES.map((st) => ms(passes.find((p) => p.name === st)?.ms))];
    }),
  };
}

const field = (c: CaseRun | undefined, key: string) => c?.fields[key]?.stats.median;
const nsToMs = (n: number | undefined) => (n === undefined ? undefined : n / 1e6);
const switches = (c: CaseRun | undefined) => {
  const v = field(c, "nvcsw");
  const i = field(c, "nivcsw");
  return v === undefined || i === undefined ? undefined : v + i;
};

/** The time each program measured itself, the ratios, and whether the checksums agree. */
function speedTables(results: readonly CmpResult[]): Tables[] {
  return [
    caseTable(results, "Case time (ms, measured in the program, median)", (c) => ms(c?.ms.median)),
    {
      title: "Case time ratios (xl / other language) and checksums",
      head: ["case", ...TWINS.map((l) => `xl / ${l}`), "checksum"],
      rows: allCases(results).map((c) => [
        c.name,
        ...TWINS.map((l) => ratio(c.get("xl")?.ms.median, c.get(l)?.ms.median)),
        c.differs ? "DIFFERS" : "same",
      ]),
    },
  ];
}

/** CPU time, memory and kernel events during the case, as the program measured them. */
function caseUsageTables(results: readonly CmpResult[]): Tables[] {
  return [
    caseTable(results, "Case CPU time (ms, user + system, measured in the program)", (c) => ms(nsToMs(field(c, "cpu_ns")))),
    caseTable(results, "Case system time (ms, measured in the program)", (c) => ms(nsToMs(field(c, "sys_ns")))),
    caseTable(results, "Case memory growth (MiB the case raised the peak)", (c) => mib(field(c, "rss_grow"))),
    caseTable(results, "Case peak memory (MiB at the end of the case)", (c) => mib(field(c, "rss_peak"))),
    caseTable(results, "Case minor page faults", (c) => count(field(c, "minflt"))),
    caseTable(results, "Case context switches", (c) => count(switches(c))),
  ];
}

/** The whole process of a case run alone, setup and runtime start included. */
function processTables(results: readonly CmpResult[]): Tables[] {
  return [
    caseTable(results, "Case process wall time (ms, the whole process of the case)", (c) => ms(c?.process.wallMs.median)),
    caseTable(results, "Case process CPU time (ms)", (c) => ms(c?.process.cpuMs.median)),
    caseTable(results, "Case process peak memory (MiB)", (c) => mib(c?.process.maxRss.max)),
  ];
}

/** `t` without the columns that hold no value, and in parts when it is still too wide. */
function fit(t: Tables): Tables[] {
  const used = t.head.map((_, i) => i).filter((i) => i === 0 || t.rows.some((r) => r[i] !== "-"));
  const per = MAX_COLUMNS - 1;
  const parts = Math.ceil((used.length - 1) / per);
  return Array.from({ length: parts }, (_, p) => {
    const cols = [0, ...used.slice(1 + p * per, 1 + (p + 1) * per)];
    return {
      title: parts > 1 ? `${t.title}, part ${p + 1} of ${parts}` : t.title,
      head: cols.map((i) => t.head[i]!),
      rows: t.rows.map((r) => cols.map((i) => r[i]!)),
    };
  });
}

/** The summary first, then one table per measurement. */
export function allTables(results: readonly CmpResult[]): Tables[] {
  return [
    headlineTable(results),
    worstTable(results),
    ...speedTables(results),
    ...buildTables(results),
    ...binaryTables(results),
    passesTable(results),
    ...caseUsageTables(results),
    ...processTables(results),
  ].flatMap(fit);
}

export function renderText(t: Tables): string {
  const c = style();
  const rows = t.rows.map((r) => r.map((v) => (v === "DIFFERS" ? c.red(v) : v)));
  return `${c.bold(t.title)}\n${table({ head: t.head, rows })}`;
}

function renderMarkdown(t: Tables): string {
  const line = (cells: string[]) => `| ${cells.join(" | ")} |`;
  const sep = line(t.head.map((_, i) => (i === 0 ? "---" : "---:")));
  return [`## ${t.title}`, "", line(t.head), sep, ...t.rows.map(line)].join("\n") + "\n";
}

/** The report file (results.md): what was run, then the tables. */
export function markdownReport(results: readonly CmpResult[]): string {
  const cases = allCases(results);
  const differ = cases.filter((c) => c.differs).map((c) => c.name);
  const checksums = differ.length ? `CHECKSUMS DIFFER: ${differ.join(", ")}.` : "Every checksum agrees.";
  const intro = `# bench compare\n\n${results.length} programs, ${cases.length} cases. ${checksums}\n`;
  return [intro, ...allTables(results).map(renderMarkdown)].join("\n");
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
