// WebAssembly (WASI preview 1) programs: the target, the command that runs a module in Node
// (host.mjs), and what keeps a test program from running there.
import { join } from "pathe";
import { exists } from "../../lib/fs";

export const WASM_TARGET = "wasm32-wasip1";

const HOST = join(import.meta.dir, "host.mjs");

/** The command line that runs `image` with `root` as `/` and `tmp` as `/tmp`. */
export const wasiArgv = (root: string, tmp: string, image: string, args: readonly string[] = []): string[] => [
  "node",
  "--no-warnings",
  HOST,
  root,
  tmp,
  image,
  ...args,
];

/** Why no test program can run as WebAssembly here, with the stdlib root `std`; undefined when they can. */
export async function wasiMissing(std: string): Promise<string | undefined> {
  if (Bun.which("node") === null) return "no node";
  // A module of the folder stands for it: a directory is no file to `exists`.
  if (!(await exists(join(std, "sys", "wasi", "index.xl")))) return `no WASI layer (sys/wasi) in the stdlib ${std}`;
  return undefined;
}

/** The reason of a `// wasm32: no REASON` line: the program cannot work on this target. */
export function wasmExclusion(text: string): string | undefined {
  return /^\/\/ wasm32: (no .+?)\s*$/m.exec(text)?.[1];
}
