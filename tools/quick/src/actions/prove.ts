// `prove`: the proofs of single files by `xlc --verify` (docs/verification.md).
import { existsSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "pathe";
import { z } from "zod";
import { compiler } from "../compiler";
import { root } from "../paths";
import { build, compilerSpec, errorText, sourceFile } from "../program";
import { readProofs } from "../proofs";
import { CheckError, describe, type JobContext, type Ran } from "../worker";
import { define } from "./define";

const AT_ONCE = 4;
const HAS_PROOF = /^\s*(?:@proof\b|ensures\s)/m;

/** The files of src that differ from HEAD and hold a proof. */
async function changedFiles(ctx: JobContext): Promise<string[]> {
  const list = async (...args: string[]) => {
    const r = await ctx.exec(["git", "-C", root, ...args, "--", "src"], { quiet: true });
    if (r.code !== 0) throw new CheckError(`git ${args[0]}: ${errorText(r)}`);
    return r.stdout.split("\n");
  };
  const names = [...(await list("diff", "--name-only", "HEAD")), ...(await list("ls-files", "--others", "--exclude-standard"))];
  return [...new Set(names)].filter((f) => f.endsWith(".xl") && existsSync(join(root, f)) && HAS_PROOF.test(readFileSync(join(root, f), "utf8")));
}

export const prove = define({
  name: "prove",
  summary:
    "Prove `@proof` functions and `ensures` clauses with `xlc --verify`: of files (with the modules they import), of a program given as source, or, with neither, of the changed files of src that hold a proof. " +
    "A failure comes with its counterexample. A file takes 2 to 5 seconds, all of src (all: true) about 20.",
  schema: {
    files: z.array(z.string()).default([]).describe("files, relative to the repository"),
    source: z.string().optional().describe("or a program as text; imports of the stdlib work"),
    all: z.boolean().default(false).describe("every proof of the compiler (src/main.xl)"),
    unwind: z.number().int().min(1).max(1_000_000).optional().describe("how often a loop may run; xlc: 32"),
    conflicts: z.number().int().min(0).optional().describe("the solver's effort per condition; xlc: 50000"),
    compiler: compilerSpec.default("current"),
    timeout_s: z.number().positive().default(300).describe("for each file"),
  },
  positional: "files",
  async run(ctx, a) {
    if ([a.files.length > 0, a.source !== undefined, a.all].filter(Boolean).length > 1) throw new CheckError("give one of files, source and all");
    let files = a.files.map((f) => resolve(root, f));
    if (a.all) files = [join(root, "src", "main.xl")];
    else if (a.source !== undefined) files = [sourceFile(ctx, a)];
    else if (files.length === 0) files = (await changedFiles(ctx)).map((f) => join(root, f));
    if (files.length === 0) throw new CheckError("no changed file of src holds a proof: give files, source or all: true");
    for (const f of files) if (!existsSync(f)) throw new CheckError(`no file ${f}`);

    const c = await compiler(ctx, a.compiler);
    const flags = ["--verify", ...(a.unwind ? ["--unwind", String(a.unwind)] : []), ...(a.conflicts !== undefined ? ["--solver-conflicts", String(a.conflicts)] : [])];
    const runs: { file: string; r: Ran }[] = [];
    await ctx.lock("heavy", async () => {
      ctx.step("prove");
      const left = [...files];
      const work = async () => {
        for (let f = left.shift(); f; f = left.shift()) {
          const file = f.startsWith(root) ? relative(root, f) : f;
          // Between two proofs xlc prints nothing, but it uses the CPU.
          runs.push({ file, r: await build(ctx, c, f, { flags, out: join(ctx.dir, "none") }, { timeoutMs: a.timeout_s * 1000, label: `prove ${file}` }) });
        }
      };
      await Promise.all(Array.from({ length: AT_ONCE }, work));
    });

    const rows = runs.map(({ file, r }) => {
      const p = readProofs(r.stdout);
      const ok = r.verdict === "exit" && r.code === 0 && p.total > 0 && p.proved === p.total;
      const why = ok ? undefined : r.verdict !== "exit" ? describe(r) : p.total === 0 && r.code === 0 ? "it holds no proof" : (errorText({ ...r, stdout: "" }, 6000) || describe(r));
      return { file, ok, proved: `${p.proved} of ${p.total}`, s: Number((r.ms / 1000).toFixed(1)), ...(p.open.length ? { open: p.open } : {}), ...(p.vacuous.length ? { vacuous: p.vacuous } : {}), ...(why ? { why } : {}) };
    });
    const bad = rows.filter((r) => !r.ok);
    return {
      ok: bad.length === 0,
      summary: bad.length ? `not proved: ${bad.map((r) => `${r.file} (${r.proved})`).join(", ")}` : rows.map((r) => `${r.file}: ${r.proved} proved`).join("; "),
      data: { files: rows },
    };
  },
});
