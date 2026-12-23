// bench compare: bench/cmp/*.xl against their twins in other languages, each case in its own process.
// bench/util (the compiler's own library against the standard libraries) joins only when named by
// a pattern, so a plain run and the recorded history stay the cmp set.
import type { Context } from "../../../cli";
import { type Mode, modeText, Xlc } from "../../../lib/cmd";
import { fail } from "../../../lib/errors";
import { withTempDir, write } from "../../../lib/fs";
import { log } from "../../../lib/output";
import { hostPath, repo } from "../../../lib/paths";
import { type SeriesFlags, writeJson } from "../shared/options";
import { discoverPrograms } from "../shared/discover";
import { CmpFailure, type CmpResult, findTools, type Lang, measureCmp, noise } from "./measure";
import { checkRecordName, recordMeta, writeRecord } from "./record";
import { allTables, compareJson, renderMarkdown, renderText } from "./report";

export interface CompareOptions extends SeriesFlags {
  xlc?: string;
  buildRuns: number;
  markdown?: string;
  record?: string;
  note?: string;
  langs: Lang[];
  mode: Mode;
  pyRuns: number;
  base?: string;
  baseJson?: string;
  baseMarkdown?: string;
  baseRecord?: string;
  allowNoise?: boolean;
  history?: string;
}

/** More unsteady cases than this, and the run is not recorded. */
const NOISE_LIMIT = 0.2;

export async function benchCompare({ opts, args, toolchain }: Context<CompareOptions>): Promise<number> {
  const patterns = args[0] as string[];
  const programs = await discoverPrograms(patterns, (g) => g === "cmp" || (g === "util" && patterns.length > 0));
  if (programs.length === 0) {
    log.error("no program in bench/cmp or bench/util matches");
    return 1;
  }
  if (opts.mode !== "release" && (opts.record || opts.baseRecord)) fail(`only release builds are recorded, not --mode ${opts.mode}`);
  const history = opts.history ? hostPath(opts.history) : repo.path("bench", "history");
  for (const name of [opts.record, opts.baseRecord]) if (name) await checkRecordName(history, name);
  const [xlc, stdFlags] = await Promise.all([toolchain.compilerUnderTest(opts.xlc), toolchain.stdFlags()]);
  const base = opts.base ? new Xlc(hostPath(opts.base)) : undefined;
  const { tools, missing } = findTools(opts.langs);
  if (missing.length) log.note(`no tool on PATH for ${missing.join(", ")}: these twins are skipped`);
  log.note(modeText(opts.mode));
  log.note(
    `${programs.length} programs: ${opts.buildRuns} builds per language, then each case alone, ` +
      `${opts.warmup} warmup + ${opts.runs} runs`,
  );
  const results: CmpResult[] = [];
  const baseResults: CmpResult[] = [];
  try {
    await withTempDir("compare", async (dir) => {
      for (const p of programs) {
        log.note(`${p.name} (${results.length + 1}/${programs.length})`);
        const { runs, warmup, buildRuns, pyRuns, mode } = opts;
        const r = await measureCmp(p, { xlc, base, stdFlags, tools, dir, runs, warmup, buildRuns, pyRuns, mode });
        results.push(r.result);
        if (r.base) baseResults.push(r.base);
      }
    });
  } catch (e) {
    if (!(e instanceof CmpFailure)) throw e;
    await log.print(e.result.output);
    log.error(e.message);
    return 1;
  }
  const tables = allTables(results);
  for (const t of tables) await log.print(renderText(t));
  if (opts.markdown) {
    await write(hostPath(opts.markdown), tables.map(renderMarkdown).join("\n"));
    log.note(`wrote ${opts.markdown}`);
  }
  await writeJson(opts.json, compareJson(results));
  if (base) {
    await writeJson(opts.baseJson, compareJson(baseResults));
    if (opts.baseMarkdown) await write(hostPath(opts.baseMarkdown), allTables(baseResults).map(renderMarkdown).join("\n"));
  }
  for (const r of results) for (const c of r.differ) log.error(`${r.name}/${c}: the languages print different checksums`);
  const differ = results.some((r) => r.differ.length > 0);
  if (!opts.record && !opts.baseRecord) return differ ? 1 : 0;
  if (differ) {
    log.error("not recorded: a checksum differs");
    return 1;
  }
  const unsteady = noise([...results, ...baseResults]);
  if (unsteady > NOISE_LIMIT && !opts.allowNoise) {
    log.error(`not recorded: the machine was not steady, ${(unsteady * 100).toFixed(0)}% of the cases vary by more than 15% between runs; run it again on an idle machine`);
    return 1;
  }
  const settings = { runs: opts.runs, warmup: opts.warmup, buildRuns: opts.buildRuns, pyRuns: opts.pyRuns };
  const sides = [
    { name: opts.baseRecord, xlc: base!, results: baseResults },
    { name: opts.record, xlc, results },
  ];
  for (const s of sides) {
    if (!s.name) continue;
    const meta = await recordMeta(s.name, opts.note, s.xlc, tools, settings);
    const dir = await writeRecord(history, s.name, {
      "meta.json": `${JSON.stringify(meta, null, 2)}\n`,
      "results.md": allTables(s.results).map(renderMarkdown).join("\n"),
      "results.json": `${JSON.stringify(compareJson(s.results), null, 2)}\n`,
    });
    log.note(`recorded ${dir}`);
  }
  return 0;
}
