import { dirname } from "pathe";
import type { Context } from "../../cli";
import { Xlc } from "../../lib/cmd";
import { mkdirs } from "../../lib/fs";
import { Stopwatch } from "../../lib/metrics";
import { fmt, log } from "../../lib/output";
import { hostPath, repo } from "../../lib/paths";

export interface BuildOptions {
  out?: string;
  xlc?: string;
}

/** Builds src/main.xl with the stdlib; with the released xlc unless --xlc is given. */
export async function build({ opts, rest, toolchain }: Context<BuildOptions>): Promise<number> {
  const out = opts.out ? hostPath(opts.out) : repo.builtXlc();
  // $XLC is not read here: it names the compiler under test, often the one this build makes.
  const compiler = opts.xlc ? Promise.resolve(new Xlc(hostPath(opts.xlc))) : toolchain.releasedXlc();
  const [xlc, std] = await Promise.all([compiler, toolchain.stdFlags()]);
  await mkdirs(dirname(out));
  const clock = new Stopwatch();
  const code = await xlc.build("src/main.xl", { flags: [...std, ...rest], out, cwd: repo.root });
  if (code === 0) log.note(`built ${repo.short(out)} in ${fmt.ms(clock.ms)}`);
  return code;
}
