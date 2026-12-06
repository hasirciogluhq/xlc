import { fmt, style, table } from "../../../lib/output";
import type { Case, ProgramResult, Side } from "./measure";

const spread = (s: { median: number; stddev: number }) => fmt.spread(s.median, s.stddev);
const fine = (s: { median: number; stddev: number }) =>
  s.stddev > 0 ? `${fmt.fineMs(s.median)} ± ${fmt.fineMs(s.stddev)}` : fmt.fineMs(s.median);

/** One row per program: the builds, the binaries, the whole runs. */
export function renderPrograms(results: readonly ProgramResult[]): string {
  const c = style();
  const ratio = (t: Side | undefined, r: ProgramResult) =>
    t ? fmt.ratio(r.xlc.run.wall.median / t.run.wall.median) : "-";
  return table({
    head: [
      "program",
      "xlc build",
      "rustc build",
      "go build",
      "xlc binary",
      "xlc run",
      "rust run",
      "go run",
      "xlc / rust",
      "xlc / go",
      "output",
    ],
    rows: results.map((r) => [
      r.name,
      spread(r.xlc.build.wall),
      r.rust ? spread(r.rust.build.wall) : "-",
      r.go ? spread(r.go.build.wall) : "-",
      fmt.bytes(r.xlc.binary),
      spread(r.xlc.run.wall),
      r.rust ? spread(r.rust.run.wall) : "-",
      r.go ? spread(r.go.run.wall) : "-",
      ratio(r.rust, r),
      ratio(r.go, r),
      r.same === undefined ? "-" : r.same ? c.green("same") : c.red("DIFFERS"),
    ]),
  });
}

/** One row per case: the time the programs measured themselves. */
export function renderCases(results: readonly ProgramResult[]): string {
  const c = style();
  const rows: string[][] = [];
  for (const r of results) {
    const rs = new Map((r.rust?.cases ?? []).map((k) => [k.name, k]));
    const go = new Map((r.go?.cases ?? []).map((k) => [k.name, k]));
    for (const k of r.xlc.cases) {
      const t = rs.get(k.name);
      const g = go.get(k.name);
      const twins = [r.rust && t, r.go && g].filter((x) => x !== undefined);
      const same = twins.every((x) => x && x.sum === k.sum) && (!r.rust || t) && (!r.go || g);
      rows.push([
        `${r.name}/${k.name}`,
        fine(k.ms),
        t ? fine(t.ms) : "-",
        g ? fine(g.ms) : "-",
        t ? fmt.ratio(k.ms.median / t.ms.median) : "-",
        g ? fmt.ratio(k.ms.median / g.ms.median) : "-",
        !r.rust && !r.go ? "-" : same ? c.green("same") : c.red("DIFFERS"),
      ]);
    }
  }
  return rows.length === 0
    ? ""
    : table({ head: ["case", "xlc", "rust", "go", "xlc / rust", "xlc / go", "checksum"], rows });
}

/** The results for --json: numbers only. */
export function programsJson(results: readonly ProgramResult[]): unknown {
  const cases = (cs: readonly Case[]) =>
    cs.map((k) => ({ name: k.name, ms: k.ms, samples: k.samples, sum: k.sum, fields: k.fields }));
  const side = (s: Side | undefined) =>
    s && {
      build: { wall: s.build.wall, user: s.build.user, system: s.build.system, maxRss: s.build.maxRss },
      binary: s.binary,
      run: { wall: s.run.wall, user: s.run.user, system: s.run.system, maxRss: s.run.maxRss },
      cases: cases(s.cases),
    };
  return results.map((r) => ({ name: r.name, xlc: side(r.xlc), rust: side(r.rust), go: side(r.go), same: r.same }));
}
