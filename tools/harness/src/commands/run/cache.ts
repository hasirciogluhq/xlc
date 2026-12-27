// The programs of `run`, kept in build/harness/run, so that an unchanged one is not built again.
import { readdir } from "node:fs/promises";
import { basename, dirname, join } from "pathe";
import type { Xlc } from "../../lib/cmd";
import { dropOld, exists, mkdirs, move, readText, sha256, sha256File, touch } from "../../lib/fs";
import { host } from "../../lib/host";
import { repo } from "../../lib/paths";
import { pin } from "../../toolchain/pin";

const KEEP_PROGRAMS = 16;
/** Above this a folder is no program of its own, and reading it takes longer than it saves. */
const MAX_ENTRIES = 2000;

/** The .xl files below `dir`, sorted; undefined when the folder is too large. */
async function sources(dir: string): Promise<string[] | undefined> {
  const files: string[] = [];
  const open = [dir];
  let seen = 0;
  for (let d = open.pop(); d !== undefined; d = open.pop()) {
    for (const e of await readdir(d, { withFileTypes: true })) {
      if (++seen > MAX_ENTRIES) return undefined;
      if (e.name.startsWith(".") || e.name === "node_modules") continue;
      if (e.isSymbolicLink()) return undefined;
      if (e.isDirectory()) open.push(join(d, e.name));
      else if (e.name.endsWith(".xl")) files.push(join(d, e.name));
    }
  }
  return files.sort();
}

/**
 * The place of the program in the cache. Its name covers the compiler, the stdlib, the flags and
 * every .xl file below the folder of the program. Undefined when that does not cover the program:
 * a file imports a path with `..`, or a flag may name another file.
 */
export async function cachedProgram(xlc: Xlc, file: string, std: readonly string[], flags: readonly string[]): Promise<string | undefined> {
  if (flags.some((f) => !/^(-O\d|-g\d?|-[DU]\w+(=\w*)?|--test)$/.test(f))) return undefined;
  const files = await sources(dirname(file));
  if (!files) return undefined;
  const hash = [await sha256File(xlc.path), pin.std.commit, ...std, "|", ...flags, "|", file];
  for (const f of files) {
    const text = await readText(f);
    if (/^\s*(import|from|export)\b.*["/]\.\.["/]/m.test(text)) return undefined;
    hash.push(f, sha256(text));
  }
  return repo.cache("run", `${basename(file, ".xl")}-${sha256(hash.join("\n")).slice(0, 16)}${host.exe}`);
}

/** Whether the program is there; it then counts as used now. */
export async function isKept(bin: string): Promise<boolean> {
  if (!(await exists(bin))) return false;
  await touch(bin);
  return true;
}

/** Moves a built program into the cache and drops those used longest ago. */
export async function keep(built: string, bin: string): Promise<void> {
  const dir = dirname(bin);
  await mkdirs(dir);
  await dropOld(dir, "", KEEP_PROGRAMS);
  await move(built, bin);
}
