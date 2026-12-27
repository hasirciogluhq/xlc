import { join } from "pathe";
import type { Context } from "../../cli";
import { withTempDir } from "../../lib/fs";
import { host } from "../../lib/host";
import { log } from "../../lib/output";
import { hostPath } from "../../lib/paths";
import { status, statusRaw } from "../../lib/process";
import { cachedProgram, isKept, keep } from "./cache";

export interface RunOptions {
  xlc?: string;
  flag: string[];
  cache: boolean;
  raw: boolean;
}

/** Builds a program with the stdlib, unless the cache has it, and runs it with the arguments. */
export async function runProgram({ opts, args, toolchain }: Context<RunOptions>): Promise<number> {
  const [name, programArgs] = args as [string, string[]];
  const file = hostPath(name);
  const [xlc, std] = await Promise.all([toolchain.explicitOrReleased(opts.xlc), toolchain.stdFlags()]);
  // A program that starts the compiler itself, such as the hooks of tools/hooks, finds it here.
  const env = { XLC: xlc.path };
  const start = (bin: string) => (opts.raw ? statusRaw : status)([bin, ...programArgs], { env });

  const kept = opts.cache ? await cachedProgram(xlc, file, std, opts.flag) : undefined;
  if (kept && (await isKept(kept))) return start(kept);
  return withTempDir("run", async (dir) => {
    const bin = join(dir, `prog${host.exe}`);
    const built = await xlc.compile(file, { flags: [...std, ...opts.flag], out: bin });
    if (built.output) log.stderr(built.output);
    if (built.code !== 0) return built.code;
    // A build with warnings is made again, so that they are seen each time.
    if (!kept || built.output) return start(bin);
    await keep(bin, kept);
    return start(kept);
  });
}
