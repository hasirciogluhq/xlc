// Processes whose output is read as it comes (line by line), or kept per stream.
import { launch } from "./launch";
import type { ProcessResult, SpawnOptions } from "./options";

/** Hands every whole line of the stream to `onLine`, without its line end. */
async function eachLine(stream: ReadableStream<Uint8Array>, onLine: (line: string) => void): Promise<void> {
  const decoder = new TextDecoder();
  let rest = "";
  for await (const chunk of stream) {
    rest += decoder.decode(chunk, { stream: true });
    let end = rest.indexOf("\n");
    while (end >= 0) {
      onLine(rest.slice(0, end).replace(/\r$/, ""));
      rest = rest.slice(end + 1);
      end = rest.indexOf("\n");
    }
  }
  rest += decoder.decode();
  if (rest !== "") onLine(rest.replace(/\r$/, ""));
}

/**
 * Runs a command and hands each line of its stdout and stderr to `onLine` as soon as it comes, in
 * the order the lines came.
 */
export async function streamLines(
  argv: readonly string[],
  opts: SpawnOptions,
  onLine: (line: string) => void,
): Promise<ProcessResult> {
  const { process, finish } = launch(argv, opts, "pipe");
  await Promise.all([eachLine(process.stdout, onLine), eachLine(process.stderr, onLine)]);
  return finish();
}

export interface SeparateResult extends ProcessResult {
  stdout: string;
  stderr: string;
}

/**
 * Runs a command and keeps stdout and stderr apart. Two runs that print the same to each stream
 * compare equal however the lines of the two streams interleaved.
 */
export async function captureSeparate(argv: readonly string[], opts: SpawnOptions = {}): Promise<SeparateResult> {
  const { process, finish } = launch(argv, opts, "pipe");
  const [stdout, stderr] = await Promise.all([new Response(process.stdout).text(), new Response(process.stderr).text()]);
  return { ...(await finish()), stdout, stderr };
}
