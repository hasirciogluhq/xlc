// Where a bench writes its results: results.md and results.json in the folder `out`.
import { join, resolve } from "pathe";
import { z } from "zod";
import { MODES } from "../../../harness/src/lib/cmd";
import { logDir, root, writeWhole } from "../paths";
import type { Compiler } from "../compiler";
import type { JobContext } from "../worker";

export const modeArg = z.enum(MODES).default("release").describe("how every language builds: release (-O3), o2, or debug (no optimization, debug info)");

export const outArg = z.string().optional().describe("the folder of results.md and results.json; a relative path starts at the repository; default: the log folder of the job, .mcp/logs/JOB");

export const outDir = (ctx: JobContext, out?: string) => (out ? resolve(root, out) : logDir(ctx.job.id));

/** What was measured: a line for each compiler. */
export const measured = (cs: readonly Compiler[]) => cs.map((c) => `${c.spec}: ${c.source}`);

/** Writes both files; the path of the readable one. */
export function saveResults(ctx: JobContext, out: string | undefined, title: string, cs: readonly Compiler[], how: string, summary: string, tables: string, data: unknown): string {
  const dir = outDir(ctx, out);
  const file = join(dir, "results.md");
  writeWhole(file, `# ${title}\n\n${summary}.\n\n${[...measured(cs), how].map((l) => `- ${l}`).join("\n")}\n\n${tables.trimEnd()}\n`);
  writeWhole(join(dir, "results.json"), `${JSON.stringify({ title, date: new Date().toISOString(), measured: measured(cs), how, summary, ...(data as object) }, null, 2)}\n`);
  return file;
}

/** A Markdown table; every column after the first is a number. */
export const mdTable = (head: string[], rows: string[][]) =>
  [head, head.map((_, i) => (i === 0 ? "---" : "---:")), ...rows].map((r) => `| ${r.join(" | ")} |`).join("\n");
