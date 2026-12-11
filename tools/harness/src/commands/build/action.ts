import { dirname } from "pathe";
import type { Context } from "../../cli";
import { COMPILER_LEVEL, Xlc } from "../../lib/cmd";
import { mkdirs } from "../../lib/fs";
import { hostPath, repo } from "../../lib/paths";
import { phase } from "../../lib/progress";

export interface BuildOptions {
  out?: string;
  xlc?: string;
}

/**
 * Builds src/main.xl with the stdlib at COMPILER_LEVEL; with the released xlc unless --xlc is given. A start line,
 * and an end line with the wall time, CPU time and peak memory of the build.
 */
export async function build({ opts, rest, toolchain }: Context<BuildOptions>): Promise<number> {
  const out = opts.out ? hostPath(opts.out) : repo.builtXlc();
  // $XLC is not read here: it names the compiler under test, often the one this build makes.
  const compiler = opts.xlc ? Promise.resolve(new Xlc(hostPath(opts.xlc))) : toolchain.releasedXlc();
  const [xlc, std] = await Promise.all([compiler, toolchain.stdFlags()]);
  await mkdirs(dirname(out));
  const by = opts.xlc ? repo.short(xlc.path) : "the released xlc";
  let code = 0;
  await phase(`build ${repo.short(out)}: ${by} builds src/main.xl`, "build", async () => {
    // The flags after `--` come last: a `-O` there overrides the level.
    code = await xlc.build("src/main.xl", { flags: [...std, COMPILER_LEVEL, ...rest], out, cwd: repo.root });
    return code === 0 ? { ok: true, note: `built ${repo.short(out)}` } : { ok: false, note: `exit ${code}` };
  });
  return code;
}
