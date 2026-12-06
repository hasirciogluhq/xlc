import { $ } from "bun";
import { status } from "../process";

export const git = {
  /** A shallow clone of one tag or branch; the exit status. */
  cloneShallow(repository: string, ref: string, dir: string): Promise<number> {
    return status(["git", "-c", "advice.detachedHead=false", "clone", "-q", "--depth", "1", "--branch", ref, repository, dir]);
  },

  /** The tag names of a remote repository, without the refs/tags/ prefix; undefined when it cannot be read. */
  async remoteTags(repository: string): Promise<string[] | undefined> {
    const r = await $`git ls-remote --tags --refs ${repository}`.quiet().nothrow();
    if (r.exitCode !== 0) return undefined;
    return r.stdout
      .toString()
      .split("\n")
      .map((l) => l.split("\t")[1]?.replace(/^refs\/tags\//, ""))
      .filter((t): t is string => !!t);
  },

  /** The commit HEAD of a checkout names. */
  async head(dir: string): Promise<string> {
    return (await $`git -C ${dir} rev-parse HEAD`.quiet().text()).trim();
  },
} as const;
