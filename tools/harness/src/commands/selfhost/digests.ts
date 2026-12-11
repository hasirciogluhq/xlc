// The digests of the compiler: stage 3 compiles src/main.xl with the stdlib for every target in
// COMPILER_TARGETS, and the SHA-256 of each object goes to a file, one "<target> <sha256>" per
// line in the order of COMPILER_TARGETS. CI compares the files of every runner (ci.yml, job
// consensus): the same tree must compile to the same bytes for a target whatever host, CPU and
// code generator lineage made the compiler (diverse double-compiling).
import { dirname, join } from "pathe";
import { COMPILER_LEVEL, type Xlc } from "../../lib/cmd";
import { exists, mkdirs, remove, sha256File, tempDir, write } from "../../lib/fs";
import { repo } from "../../lib/paths";
import { orderedMap } from "../../lib/pool";
import { capture } from "../../lib/process";
import { type Check, head } from "../../lib/progress";
import { runCase } from "./case";

/** The targets the compiler itself is digested for: every target the tree builds for. */
export const COMPILER_TARGETS = [
  "aarch64-apple-darwin",
  "x86_64-apple-darwin",
  "aarch64-unknown-linux-gnu",
  "x86_64-unknown-linux-gnu",
  "i686-unknown-linux-gnu",
  "x86_64-pc-windows-msvc",
  "aarch64-pc-windows-msvc",
  "i686-pc-windows-msvc",
] as const;

/** The check: the digests of stage 3's objects of the tree, written to `file`. */
export function digestsCheck(stage3: Xlc, std: readonly string[], file: string): Check {
  return {
    id: "selfhost/digests",
    title: "digests of the tree",
    parallel: true,
    async run(ctx) {
      const work = await tempDir("digests");
      const digests = new Map<string, string>();
      let done = 0;
      ctx.progress(`0/${COMPILER_TARGETS.length}`);
      try {
        await orderedMap(COMPILER_TARGETS, ctx.jobs, async (t) => {
          await runCase(`selfhost/digests/${t}`, ctx, async () => {
            const dir = join(work, t);
            await mkdirs(dir);
            const out = join(dir, "out.o");
            const argv = [stage3.path, repo.path("src", "main.xl"), ...std, COMPILER_LEVEL, "--emit", "obj", "--target", t, "-o", "out.o"];
            const r = await capture(argv, { cwd: dir, label: `digest ${t}` });
            if (r.code !== 0 || !(await exists(out))) {
              return { ok: false, note: `stage 3 does not build the tree for ${t}`, detail: head(r.output, 20) };
            }
            const sha = await sha256File(out);
            digests.set(t, sha);
            await remove(dir);
            return { ok: true, note: sha };
          });
          ctx.progress(`${++done}/${COMPILER_TARGETS.length}`);
        });
      } finally {
        await remove(work);
      }
      if (digests.size !== COMPILER_TARGETS.length) return { ok: false, note: "no digest of every compiler target" };
      await mkdirs(dirname(file));
      await write(file, COMPILER_TARGETS.map((t) => `${t} ${digests.get(t)}\n`).join(""));
      return { ok: true, note: `the compiler for ${COMPILER_TARGETS.length} targets, in ${repo.short(file)}` };
    },
  };
}
