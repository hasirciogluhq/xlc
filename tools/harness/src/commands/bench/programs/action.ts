// bench programs: bench/GROUP/NAME/NAME.xl against their Rust and Go twins (bench/cmp and bench/util excepted).
import type { Context } from "../../../cli";
import { go, rustc } from "../../../lib/cmd";
import { withTempDir } from "../../../lib/fs";
import { log } from "../../../lib/output";
import { type SeriesFlags, writeJson } from "../shared/options";
import { discoverPrograms } from "../shared/discover";
import { BenchFailure, measureProgram, type ProgramResult } from "./measure";
import { programsJson, renderCases, renderPrograms } from "./report";

export interface ProgramsOptions extends SeriesFlags {
  xlc?: string;
  rust: boolean;
  go: boolean;
  buildRuns: number;
}

export async function benchPrograms({ opts, args, toolchain }: Context<ProgramsOptions>): Promise<number> {
  const programs = await discoverPrograms(args[0] as string[], (g) => g !== "cmp" && g !== "util");
  if (programs.length === 0) {
    log.error("no program in bench matches");
    return 1;
  }
  const [xlc, stdFlags] = await Promise.all([toolchain.compilerUnderTest(opts.xlc), toolchain.stdFlags()]);
  const rustcPath = opts.rust ? rustc.find() : null;
  if (opts.rust && !rustcPath) log.note("no rustc on PATH: the Rust twins are skipped");
  const goPath = opts.go ? go.find() : null;
  if (opts.go && !goPath) log.note("no go on PATH: the Go twins are skipped");
  log.note(
    `${programs.length} programs: ${opts.buildRuns} builds, then ${opts.warmup} warmup + ${opts.runs} runs of each binary`,
  );
  const results: ProgramResult[] = [];
  try {
    await withTempDir("bench", async (dir) => {
      for (const p of programs) {
        results.push(
          await measureProgram(p, {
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
    if (!(e instanceof BenchFailure)) throw e;
    await log.print(e.result.output);
    log.error(e.message);
    return 1;
  }
  await log.print(renderPrograms(results));
  await log.print(renderCases(results));
  await writeJson(opts.json, programsJson(results));
  const differ = results.filter((r) => r.same === false);
  for (const r of differ) log.error(`${r.name}: xlc and a twin print different output`);
  return differ.length > 0 ? 1 : 0;
}
