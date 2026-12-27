// The stdlib as a unit of one xlc (docs/units.md), kept in build/harness/units. A program built
// with it reads std's AST and objects instead of compiling std again.
import { readdir, rm, stat, utimes } from "node:fs/promises";
import { join } from "pathe";
import type { Xlc } from "../lib/cmd";
import { HarnessError } from "../lib/errors";
import { exists, mkdirs, move, sha256, sha256File } from "../lib/fs";
import { repo } from "../lib/paths";
import { pin } from "./pin";

export interface StdUnitConfig {
  std: string;
  /** The defines the importers pass too: a unit holds the configuration it was built with. */
  defines: readonly string[];
  /** Flags of the build that are no defines, such as --verify-mir. */
  extra: readonly string[];
}

/** A unit is about 12 MB, and every build of the compiler makes a new one. */
const KEEP_UNITS = 8;
/** A unit used this recently may be open in another run. */
const IN_USE_MS = 3_600_000;

/** Removes the units used longest ago, so that the newest `KEEP_UNITS` and those in use stay. */
export async function dropOldUnits(dir: string, now = Date.now()): Promise<void> {
  const names = (await readdir(dir)).filter((n) => n.startsWith("std-"));
  const at = async (name: string) => (await stat(join(dir, name)).catch(() => undefined))?.mtimeMs ?? now;
  const units = await Promise.all(names.map(async (name) => ({ name, at: await at(name) })));
  const old = units.sort((a, b) => b.at - a.at).slice(KEEP_UNITS).filter((u) => now - u.at > IN_USE_MS);
  await Promise.all(old.map((u) => rm(join(dir, u.name), { force: true })));
}

/** The unit file, written once per compiler binary, stdlib and configuration. */
export async function stdUnit(xlc: Xlc, { std, defines, extra }: StdUnitConfig): Promise<string> {
  const config = [std, pin.std.commit, ...defines, ...extra].join("\n");
  const key = `${(await sha256File(xlc.path)).slice(0, 16)}-${sha256(config).slice(0, 8)}`;
  const dir = repo.cache("units");
  const file = join(dir, `std-${key}.xlu`);
  if (await exists(file)) {
    const now = new Date();
    await utimes(file, now, now);
    return file;
  }
  await mkdirs(dir);
  await dropOldUnits(dir);
  const tmp = `${file}.${crypto.randomUUID().slice(0, 8)}.tmp`;
  const r = await xlc.emitUnit("std", ["--module-root", `std=${std}`, "-DfeatureDefaultAllocator=true", ...defines, ...extra], tmp);
  if (r.code !== 0) throw new HarnessError(`${r.output}${xlc.path} cannot write the std unit`);
  await move(tmp, file);
  return file;
}
