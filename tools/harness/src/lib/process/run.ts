import { launch } from "./launch";
import type { ProcessResult, SpawnOptions } from "./options";

/** Runs a command to the end with the harness's stdin, stdout and stderr. */
export function run(argv: readonly string[], opts: SpawnOptions = {}): Promise<ProcessResult> {
  return launch(argv, opts, "inherit").finish();
}

/** Runs a command and gives its exit status. */
export async function status(argv: readonly string[], opts: SpawnOptions = {}): Promise<number> {
  return (await run(argv, opts)).code;
}
