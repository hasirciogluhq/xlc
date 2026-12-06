// The stdlib of toolchain.json: a shallow clone of its tag in build/harness/std/TAG, checked
// against the pinned commit. HARNESS_STD_REPOSITORY is another clone source, such as a local
// checkout of xl-std.
import { dirname, join } from "pathe";
import { git } from "../lib/cmd";
import { fail } from "../lib/errors";
import { exists, mkdirs, move, readText, remove, write } from "../lib/fs";
import { log } from "../lib/output";
import { repo } from "../lib/paths";
import { retry } from "./download";
import { pin } from "./pin";

/** The import root of the stdlib (the `src` of xl-std), cloned on first use. */
export async function fetchStdlib(): Promise<string> {
  const { tag, commit } = pin.std;
  const dir = repo.cache("std", tag);
  const stamp = join(dir, ".commit");
  if ((await exists(stamp)) && (await readText(stamp)).trim() === commit) return join(dir, "src");
  const repository = Bun.env.HARNESS_STD_REPOSITORY ?? pin.std.repository;
  log.note(`fetching xl-std ${tag}`);
  const tmp = `${dir}.tmp`;
  await mkdirs(dirname(dir));
  await retry(async () => {
    await remove(tmp);
    return (await git.cloneShallow(repository, tag, tmp)) === 0;
  }, `cannot clone ${repository} at ${tag}`);
  const head = await git.head(tmp);
  if (head !== commit) fail(`xl-std ${tag} is commit ${head}, toolchain.json pins ${commit}`);
  await remove(join(tmp, ".git"));
  await write(join(tmp, ".commit"), `${head}\n`);
  await remove(dir);
  await move(tmp, dir);
  return join(dir, "src");
}
