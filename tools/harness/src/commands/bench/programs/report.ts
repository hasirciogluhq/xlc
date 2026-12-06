import { fmt, style, table } from "../../../lib/output";
import type { ProgramResult } from "./measure";

export function renderPrograms(results: readonly ProgramResult[]): string {
  const c = style();
  return table({
    head: ["program", "xlc build", "rustc build", "xlc run", "rust run", "xlc / rust", "output"],
    numeric: [1, 2, 3, 4, 5],
    rows: results.map((r) => [
      r.name,
      fmt.ms(r.xlc.build.wallMs),
      r.rust ? fmt.ms(r.rust.build.wallMs) : "-",
      fmt.spread(r.xlc.run.wall.median, r.xlc.run.wall.stddev),
      r.rust ? fmt.spread(r.rust.run.wall.median, r.rust.run.wall.stddev) : "-",
      r.rust ? fmt.ratio(r.xlc.run.wall.median / r.rust.run.wall.median) : "-",
      r.same === undefined ? "-" : r.same ? c.green("same") : c.red("DIFFERS"),
    ]),
  });
}

/** The results for --json: numbers only. */
export function programsJson(results: readonly ProgramResult[]): unknown {
  const side = (s: ProgramResult["xlc"] | undefined) =>
    s && { build: s.build, run: { wall: s.run.wall, user: s.run.user, system: s.run.system, maxRss: s.run.maxRss } };
  return results.map((r) => ({ name: r.name, xlc: side(r.xlc), rust: side(r.rust), same: r.same }));
}
