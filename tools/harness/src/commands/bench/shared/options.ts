import type { Command } from "commander";
import { positiveInt } from "../../../cli";
import { write } from "../../../lib/fs";
import { log } from "../../../lib/output";
import { hostPath } from "../../../lib/paths";

export interface SeriesFlags {
  runs: number;
  warmup: number;
  json?: string;
}

/** The options every bench command has. */
export function seriesOptions(c: Command, runs: number): Command {
  return c
    .option("-n, --runs <n>", "measured runs of each", positiveInt, runs)
    .option("-w, --warmup <n>", "unmeasured runs before them", (v) => (v === "0" ? 0 : positiveInt(v)), 1)
    .option("--json <file>", "also write the results as JSON");
}

/** Writes the results for --json. */
export async function writeJson(file: string | undefined, data: unknown): Promise<void> {
  if (!file) return;
  await write(hostPath(file), `${JSON.stringify(data, null, 2)}\n`);
  log.note(`wrote ${file}`);
}
