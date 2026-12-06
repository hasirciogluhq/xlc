import { join } from "pathe";
import type { Context } from "../../cli";
import { withTempDir } from "../../lib/fs";
import { host } from "../../lib/host";
import { hostPath } from "../../lib/paths";
import { status } from "../../lib/process";

export interface RunOptions {
  xlc?: string;
  flag: string[];
}

/** Builds a program with the stdlib in a temp directory and runs it with the arguments. */
export async function runProgram({ opts, args, toolchain }: Context<RunOptions>): Promise<number> {
  const [file, programArgs] = args as [string, string[]];
  const [xlc, std] = await Promise.all([toolchain.explicitOrReleased(opts.xlc), toolchain.stdFlags()]);
  return withTempDir("run", async (dir) => {
    const bin = join(dir, `prog${host.exe}`);
    const code = await xlc.build(hostPath(file), { flags: [...std, ...opts.flag], out: bin });
    return code !== 0 ? code : status([bin, ...programArgs]);
  });
}
