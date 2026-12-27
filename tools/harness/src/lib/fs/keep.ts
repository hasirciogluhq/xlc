import { readdir, rm, stat, utimes } from "node:fs/promises";
import { join } from "pathe";

/** An entry used this recently may be open in another run. */
const IN_USE_MS = 3_600_000;

/** Notes that a cache entry was used now. */
export async function touch(path: string): Promise<void> {
  const now = new Date();
  await utimes(path, now, now);
}

/** Removes the entries of `dir` used longest ago, so that the newest `keep` and those in use stay. */
export async function dropOld(dir: string, prefix: string, keep: number, now = Date.now()): Promise<void> {
  const names = (await readdir(dir)).filter((n) => n.startsWith(prefix));
  const at = async (name: string) => (await stat(join(dir, name)).catch(() => undefined))?.mtimeMs ?? now;
  const entries = await Promise.all(names.map(async (name) => ({ name, at: await at(name) })));
  const old = entries.sort((a, b) => b.at - a.at).slice(keep).filter((e) => now - e.at > IN_USE_MS);
  await Promise.all(old.map((e) => rm(join(dir, e.name), { recursive: true, force: true })));
}
