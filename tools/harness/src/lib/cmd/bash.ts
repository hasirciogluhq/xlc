import { repo } from "../paths";
import { status } from "../process";

/** Runs a shell script of the tree with bash, from the root; the exit status. */
export function bashScript(script: string, args: readonly string[], env: Record<string, string> = {}): Promise<number> {
  return status(["bash", repo.path(script), ...args], { cwd: repo.root, env, label: script });
}
