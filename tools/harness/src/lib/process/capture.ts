import { launch } from "./launch";
import type { CapturedResult, SpawnOptions } from "./options";

/** Collects a stream in whole lines, into `merged` (shared with the other stream) and its own text. */
async function drain(stream: ReadableStream<Uint8Array>, merged: string[]): Promise<string> {
  const decoder = new TextDecoder();
  let own = "", rest = "";
  for await (const chunk of stream) {
    rest += decoder.decode(chunk, { stream: true });
    const end = rest.lastIndexOf("\n");
    if (end < 0) continue;
    const lines = rest.slice(0, end + 1);
    merged.push(lines);
    own += lines;
    rest = rest.slice(end + 1);
  }
  rest += decoder.decode();
  if (rest !== "") {
    merged.push(rest);
    own += rest;
  }
  return own;
}

/**
 * Runs a command and keeps its output. stdout and stderr are joined line by line, in the order
 * the lines came, so one stream never splits a line of the other.
 */
export async function capture(argv: readonly string[], opts: SpawnOptions = {}): Promise<CapturedResult> {
  const { process, finish } = launch(argv, opts, "pipe");
  const merged: string[] = [];
  const [stdout] = await Promise.all([drain(process.stdout, merged), drain(process.stderr, merged)]);
  const result = await finish();
  return { ...result, output: merged.join(""), stdout };
}
