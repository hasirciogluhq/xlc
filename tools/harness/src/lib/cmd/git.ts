import { $ } from "bun";
import { status } from "../process";

export const git = {
  /** A shallow clone of one tag or branch; the exit status. */
  cloneShallow(repository: string, ref: string, dir: string): Promise<number> {
    return status(["git", "-c", "advice.detachedHead=false", "clone", "-q", "--depth", "1", "--branch", ref, repository, dir]);
  },

  /** The commit HEAD of a checkout names. */
  async head(dir: string): Promise<string> {
    return (await $`git -C ${dir} rev-parse HEAD`.quiet().text()).trim();
  },
} as const;
