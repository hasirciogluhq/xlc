// bench self: how long compilers take to build one program, by default the compiler itself.
import { join } from "pathe";
import type { Context } from "../../../cli";
import { COMPILER_LEVEL, Xlc } from "../../../lib/cmd";
import { size, withTempDir } from "../../../lib/fs";
import { host } from "../../../lib/host";
import { fmt, log, table } from "../../../lib/output";
import { hostPath, repo } from "../../../lib/paths";
import type { Toolchain } from "../../../toolchain";
import { isSeries, measure, type Series } from "../shared/measure";
import { type SeriesFlags, writeJson } from "../shared/options";

export interface SelfOptions extends SeriesFlags {
  xlc?: string[];
  file?: string;
  budget?: number;
}

interface Row {
  compiler: string;
  series: Series;
  output: number;
}

/** `released` is the released xlc; any other name is a path. Default: build/xlc. */
async function compilers(names: readonly string[] | undefined, toolchain: Toolchain): Promise<Xlc[]> {
  const list = names && names.length > 0 ? names : [repo.builtXlc()];
  return Promise.all(list.map(async (n) => (n === "released" ? toolchain.releasedXlc() : toolchain.compilerUnderTest(hostPath(n)))));
}

function render(rows: readonly Row[]): string {
  const base = rows[0]!.series.wall.median;
  return table({
    head: ["compiler", "wall (median)", "min", "user", "system", "peak RSS", "output", "vs first"],
    rows: rows.map(({ compiler, series: s, output }) => [
      repo.short(compiler),
      fmt.spread(s.wall.median, s.wall.stddev),
      fmt.ms(s.wall.min),
      fmt.ms(s.user.median),
      fmt.ms(s.system.median),
      fmt.bytes(s.maxRss),
      fmt.bytes(output),
      fmt.ratio(s.wall.median / base),
    ]),
  });
}

export async function benchSelf({ opts, rest, toolchain }: Context<SelfOptions>): Promise<number> {
  const file = opts.file ? hostPath(opts.file) : repo.path("src", "main.xl");
  const [list, std] = await Promise.all([compilers(opts.xlc, toolchain), toolchain.stdFlags()]);
  log.note(`${repo.short(file)}: ${opts.warmup} warmup + ${opts.runs} runs per compiler`);
  const rows = await withTempDir("bench", async (dir) => {
    const out: Row[] = [];
    for (const [i, xlc] of list.entries()) {
      const bin = join(dir, `out${i}${host.exe}`);
      const s = await measure([xlc.path, file, ...std, COMPILER_LEVEL, ...rest, "-o", bin], {
        runs: opts.runs,
        warmup: opts.warmup,
        cwd: repo.root,
        label: `${repo.short(xlc.path)} ${repo.short(file)}`,
      });
      if (!isSeries(s)) {
        await log.print(s.output);
        log.error(`${xlc.path} cannot build ${repo.short(file)} (exit ${s.code})`);
        return null;
      }
      out.push({ compiler: xlc.path, series: s, output: await size(bin) });
    }
    return out;
  });
  if (!rows) return 1;
  await log.print(render(rows));
  await writeJson(opts.json, { file: repo.short(file), runs: opts.runs, warmup: opts.warmup, results: rows.map((r) => ({ compiler: r.compiler, output: r.output, wall: r.series.wall, user: r.series.user, system: r.series.system, maxRss: r.series.maxRss })) });
  const over = opts.budget !== undefined ? rows.filter((r) => r.series.wall.median > opts.budget!) : [];
  for (const r of over) log.error(`${repo.short(r.compiler)}: median ${fmt.ms(r.series.wall.median)} is over the budget of ${fmt.ms(opts.budget!)}`);
  return over.length > 0 ? 1 : 0;
}
