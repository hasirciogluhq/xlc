import { join } from "pathe";

/** The files under `dir` that `pattern` matches, as full paths, sorted. None when `dir` is missing. */
export async function glob(dir: string, pattern: string): Promise<string[]> {
  const out: string[] = [];
  try {
    for await (const f of new Bun.Glob(pattern).scan({ cwd: dir, onlyFiles: true })) out.push(join(dir, f));
  } catch (e) {
    if ((e as { code?: string }).code !== "ENOENT") throw e;
  }
  return out.sort();
}
