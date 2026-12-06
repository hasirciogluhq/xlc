// The checks of `selfhost` after the chain: the tests of a stage, the i686 check of the tree, and
// the xl tool built by stage 3.
import { join } from "pathe";
import type { Xlc } from "../../lib/cmd";
import { mkdirs } from "../../lib/fs";
import { host } from "../../lib/host";
import { STAMPED } from "../../lib/output";
import { repo } from "../../lib/paths";
import { capture, streamLines } from "../../lib/process";
import { type Check, head, phase } from "../../lib/progress";
import type { Toolchain } from "../../toolchain";
import { runE2e } from "../e2e/action";
import { makeSuites, SUITE_NAMES } from "../unit/suites";

const MAIN = repo.path("tools", "harness", "main.ts");

/** A line without its colors and without the clock a child harness put before it. */
const plain = (line: string): string => line.replace(/\x1b\[[0-9;]*m/g, "").replace(STAMPED, "").trimStart();

/** A result line of a test case: `ok   [...]`, `FAIL [...]`, `skip [...]`. */
const RESULT = /^(ok|FAIL|skip)\b/;

/**
 * The unit tests of a stage: `harness unit` as a child process. Its lines are printed as they
 * come, with the clock the child gave them; its result lines are counted for the progress. The
 * note of the end line is the child's summary line.
 */
export function unitCheck(stage: number, xlc: Xlc, toolchain: Toolchain): Check {
  return {
    id: `selfhost/stage${stage}/unit`,
    title: `stage ${stage} unit tests`,
    parallel: true,
    async run(ctx) {
      const suites = makeSuites(SUITE_NAMES, xlc, toolchain, false);
      const total = (await Promise.all(suites.map((s) => s.discover()))).reduce((n, f) => n + f.length, 0);
      let done = 0;
      let summary = "";
      let printed = Promise.resolve();
      ctx.progress(`0/${total}`);
      const argv = [process.execPath, MAIN, "unit", xlc.path, "-j", String(ctx.jobs)];
      const r = await streamLines(argv, { cwd: repo.root, label: `stage ${stage} unit tests` }, (line) => {
        const p = plain(line);
        if (RESULT.test(p)) ctx.progress(`${++done}/${total}`);
        // The counts of the summary line; its cost is the end line's.
        if (p.startsWith("unit:")) summary = p.split(" | ")[0]!;
        printed = printed.then(() => ctx.print(`${line}\n`));
      });
      await printed;
      return r.code === 0 ? { ok: true, note: summary } : { ok: false, note: `exit ${r.code}: ${summary}` };
    },
  };
}

/** The e2e tests of a stage, run in the harness (commands/e2e). */
export function e2eCheck(stage: number, xlc: Xlc, toolchain: Toolchain): Check {
  return {
    id: `selfhost/stage${stage}/e2e`,
    title: `stage ${stage} e2e tests`,
    // Small programs, links and containers: its processes mostly wait.
    parallel: true,
    light: true,
    async run(ctx) {
      const code = await runE2e({ xlc, toolchain, jobs: ctx.jobs });
      return code === 0 ? { ok: true, note: "e2e passed" } : { ok: false, note: "an e2e check failed" };
    },
  };
}

/**
 * The tree must also compile for a 32-bit target, where `usize` is not `u64`: stage 3 checks it
 * for i686 Windows (no code generation, no linker).
 */
export function i686Check(stage3: Xlc, std: readonly string[]): Check {
  return {
    id: "selfhost/i686",
    title: "i686",
    parallel: false,
    async run() {
      const argv = [stage3.path, "src/main.xl", ...std, "--target", "i686-pc-windows-msvc", "--check"];
      const r = await capture(argv, { cwd: repo.root, label: "stage 3 --check i686" });
      return r.code === 0
        ? { ok: true, note: "the tree compiles for i686" }
        : { ok: false, note: "the tree does not compile for i686", detail: head(r.output) };
    },
  };
}

/** Stage 3 builds the xl tool from its source, and the program starts and prints its version. */
export function xlCheck(stage3: Xlc, std: readonly string[], xlsrc: string, work: string): Check {
  return {
    id: "selfhost/xl",
    title: "xl chain",
    parallel: false,
    async run(ctx) {
      const opts = { print: ctx.print };
      const xl = join(work, "xl", `xl${host.exe}`);
      const built = await phase(`xl: stage 3 builds xl from ${xlsrc}`, "selfhost/xl/build", async () => {
        await mkdirs(join(work, "xl"));
        const r = await capture([stage3.path, "src/main.xl", ...std, "-o", xl], { cwd: xlsrc, label: "stage 3 builds xl" });
        return r.code === 0 ? { ok: true, note: "built" } : { ok: false, note: "stage 3 does not build xl", detail: head(r.output) };
      }, opts);
      if (!built.ok) return { ok: false, note: "stage 3 does not build xl" };
      let version = "";
      const started = await phase("xl: the program starts", "selfhost/xl/start", async () => {
        const r = await capture([xl, "version"], { label: "xl version" });
        version = r.output.trim();
        return r.code === 0
          ? { ok: true, note: version }
          : { ok: false, note: "the xl stage 3 built does not start", detail: head(r.output) };
      }, opts);
      return started.ok ? { ok: true, note: `stage 3 builds xl (${version})` } : { ok: false, note: "the xl stage 3 built does not start" };
    },
  };
}
