// bench compare: bench/cmp/*.xl against their Rust and Go twins, each case in its own process.
// bench/util (the compiler's own library against the standard libraries) joins only when named by
// a pattern, so a plain run and the recorded history stay the cmp set.
import type { Context } from "../../../cli";
import { go, rustc } from "../../../lib/cmd";
import { withTempDir, write } from "../../../lib/fs";
import { log } from "../../../lib/output";
import { hostPath } from "../../../lib/paths";
import { type SeriesFlags, writeJson } from "../shared/options";
import { discoverPrograms } from "../shared/discover";
import { CmpFailure, type CmpResult, measureCmp } from "./measure";
import { checkRecordName, recordMeta, writeRecord } from "./record";
import { allTables, compareJson, renderMarkdown, renderText } from "./report";

export interface CompareOptions extends SeriesFlags {
  xlc?: string;
  buildRuns: number;
  markdown?: string;
  record?: string;
  note?: string;
}

export async function benchCompare({ opts, args, toolchain }: Context<CompareOptions>): Promise<number> {
  const patterns = args[0] as string[];
  const programs = await discoverPrograms(patterns, (g) => g === "cmp" || (g === "util" && patterns.length > 0));
  if (programs.length === 0) {
    log.error("no program in bench/cmp or bench/util matches");
    return 1;
  }
  if (opts.record) await checkRecordName(opts.record);
  const [xlc, stdFlags] = await Promise.all([toolchain.compilerUnderTest(opts.xlc), toolchain.stdFlags()]);
  const rustcPath = rustc.find();
  const goPath = go.find();
  if (!rustcPath) log.note("no rustc on PATH: the Rust twins are skipped");
  if (!goPath) log.note("no go on PATH: the Go twins are skipped");
  log.note(
    `${programs.length} programs: ${opts.buildRuns} builds per language, then each case alone, ` +
      `${opts.warmup} warmup + ${opts.runs} runs`,
  );
  const results: CmpResult[] = [];
  try {
    await withTempDir("compare", async (dir) => {
      for (const p of programs) {
        results.push(
          await measureCmp(p, {
            xlc,
            stdFlags,
            rustc: rustcPath,
            go: goPath,
            dir,
            runs: opts.runs,
            warmup: opts.warmup,
            buildRuns: opts.buildRuns,
          }),
        );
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
  for (const r of results) for (const c of r.differ) log.error(`${r.name}/${c}: the languages print different checksums`);
  const differ = results.some((r) => r.differ.length > 0);
  if (opts.record && differ) log.error(`not recorded: a checksum differs`);
  else if (opts.record) {
    const settings = { runs: opts.runs, warmup: opts.warmup, buildRuns: opts.buildRuns };
    const meta = await recordMeta(opts.record, opts.note, xlc, rustcPath, goPath, settings);
    const dir = await writeRecord(opts.record, {
      "meta.json": `${JSON.stringify(meta, null, 2)}\n`,
      "results.md": tables.map(renderMarkdown).join("\n"),
      "results.json": `${JSON.stringify(compareJson(results), null, 2)}\n`,
    });
    log.note(`recorded ${dir}`);
  }
  return differ ? 1 : 0;
}
