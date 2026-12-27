import { log } from "../output";
import { launch } from "./launch";
import type { ProcessResult, SpawnOptions } from "./options";

/** Hands a stream on in whole lines, as they come; the rest when it ends. */
async function forward(stream: ReadableStream<Uint8Array>, sink: (text: string) => void | Promise<void>): Promise<void> {
  const decoder = new TextDecoder();
  let rest = "";
  for await (const chunk of stream) {
    rest += decoder.decode(chunk, { stream: true });
    const end = rest.lastIndexOf("\n");
    if (end < 0) continue;
    await sink(rest.slice(0, end + 1));
    rest = rest.slice(end + 1);
  }
  rest += decoder.decode();
  if (rest !== "") await sink(`${rest}\n`);
}

/**
 * Runs a command to the end with the harness's stdin. Its stdout and stderr go to the harness's
 * own, line by line, each line with the clock of the harness (lib/output).
 */
export async function run(argv: readonly string[], opts: SpawnOptions = {}): Promise<ProcessResult> {
  const { process, finish } = launch(argv, opts, "pipe", "inherit");
  await Promise.all([forward(process.stdout, (t) => log.print(t)), forward(process.stderr, (t) => log.stderr(t))]);
  return finish();
}

/** Runs a command on the harness's own stdin, stdout and stderr, byte for byte, and gives its exit status. */
export async function statusRaw(argv: readonly string[], opts: SpawnOptions = {}): Promise<number> {
  return (await launch(argv, opts, "inherit").finish()).code;
}

/** Runs a command and gives its exit status. */
export async function status(argv: readonly string[], opts: SpawnOptions = {}): Promise<number> {
  return (await run(argv, opts)).code;
}
