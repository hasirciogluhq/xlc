// The files of a cache root (src/cache) and their times, for the cases that count what a build wrote.
import { readdir, stat, utimes } from "node:fs/promises";
import { join } from "pathe";
import { isDir } from "../env";

/** Every file below `dir`, full paths; none when there is no such directory. */
export async function filesBelow(dir: string): Promise<string[]> {
  if (!(await isDir(dir))) return [];
  const names = await readdir(dir, { recursive: true });
  const all = await Promise.all(
    names.map(async (n) => {
      const p = join(dir, n);
      return (await stat(p)).isFile() ? p : null;
    }),
  );
  return all.filter((p): p is string => p !== null);
}

const HOUR = 3600 * 1000;
/** Older than the run of a test, and young enough that a hit gives an entry no new time. */
export const OLD = new Date(Date.now() - 12 * HOUR);
/** A file written after this was written again by the build. */
export const SINCE = new Date(Date.now() - 6 * HOUR);

export async function touchOld(dir: string): Promise<void> {
  await Promise.all((await filesBelow(dir)).map((f) => utimes(f, OLD, OLD)));
}
