// The report of `bench compare`, made from invented results: `bun test tools/harness`.
import { expect, test } from "bun:test";
import { stats } from "../../../lib/metrics";
import { type CaseRun, type CmpResult, LANGS, type LangResult, usageStats } from "./measure";
import { allTables, markdownReport, MAX_COLUMNS } from "./report";

const usage = (n: number) => usageStats([{ wallMs: n, userMs: n, systemMs: 1, maxRss: n * 1048576 }]);

function caseRun(n: number): CaseRun {
  const field = (v: number) => ({ stats: stats([v]), samples: [v] });
  const fields = Object.fromEntries(
    ["cpu_ns", "sys_ns", "rss_grow", "rss_peak", "minflt", "nvcsw", "nivcsw"].map((k) => [k, field(n * 1e6)]),
  );
  return { sum: "1", ms: stats([n]), samples: [n], fields, process: usage(n) };
}

const PASSES = ["load", "sema", "hir", "mir", "analysis", "opt", "codegen", "link", "total"].map((name) => ({ name, ms: 1 }));

function program(name: string, cases: string[], differ: string[] = []): CmpResult {
  const side = (n: number, py: boolean): LangResult => ({
    build: py ? undefined : usage(n),
    passes: n === 1 ? PASSES : undefined,
    binary: py ? 0 : n * 4096,
    stripped: py ? 0 : n * 2048,
    sections: py ? {} : { "__TEXT,__text": n * 1024, __DATA: n * 512 },
    cases: new Map(cases.map((c) => [c, caseRun(n)])),
  });
  return { name, cases, differ, langs: Object.fromEntries(LANGS.map((l, i) => [l, side(i + 1, l === "py")])) };
}

const results = [program("cmp/one", ["alpha", "beta"]), program("cmp/two", ["gamma"], ["gamma"])];
const tables = allTables(results);
const column = (title: string) => tables.find((t) => t.title.startsWith(title))!.rows.map((r) => r[0]);

test("no table has more than MAX_COLUMNS columns", () => {
  expect(MAX_COLUMNS).toBeLessThanOrEqual(7);
  for (const t of tables) {
    expect(t.head.length).toBeLessThanOrEqual(MAX_COLUMNS);
    for (const row of t.rows) expect(row.length).toBe(t.head.length);
  }
  const lines = markdownReport(results).split("\n").filter((l) => l.startsWith("|"));
  for (const line of lines) expect(line.split("|").length - 2).toBeLessThanOrEqual(MAX_COLUMNS);
});

test("every case and program is in every table of its measurement", () => {
  const perCase = tables.filter((t) => t.head[0] === "case" && !t.title.startsWith("Summary"));
  const perProgram = tables.filter((t) => t.head[0] === "program");
  // time, ratios, 6 of the case itself, 3 of its process
  expect(perCase.length).toBe(11);
  // 3 of the build, 4 of the binary, the stages in 2 parts
  expect(perProgram.length).toBe(9);
  for (const t of perCase) expect(t.rows.map((r) => r[0])).toEqual(["cmp/one/alpha", "cmp/one/beta", "cmp/two/gamma"]);
  for (const t of perProgram) expect(t.rows.map((r) => r[0])).toEqual(["cmp/one", "cmp/two"]);
});

test("a table too wide is split with every column kept", () => {
  const stages = tables.filter((t) => t.title.startsWith("xlc stages"));
  expect(stages.flatMap((t) => t.head.slice(1))).toEqual(PASSES.map((p) => p.name));
});

test("the report opens with the summary and tells of a differing checksum", () => {
  const text = markdownReport(results);
  expect(text).toContain("2 programs, 3 cases. CHECKSUMS DIFFER: cmp/two/gamma.");
  expect(tables[0]!.title).toStartWith("Summary");
  expect(column("Summary: xl / other")).toEqual(LANGS.filter((l) => l !== "xl"));
  expect(text.indexOf("## Summary")).toBeLessThan(text.indexOf("## Case time"));
});
