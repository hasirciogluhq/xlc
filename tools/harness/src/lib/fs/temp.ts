import { repo } from "../paths";
import { mkdirs, remove } from "./dirs";

/**
 * A new empty directory in build/harness/tmp. It is on the device of build/harness, so a file
 * made in it moves into the cache with a rename (a system temp directory may be on another drive).
 */
export async function tempDir(name: string): Promise<string> {
  const dir = repo.cache("tmp", `${name}-${crypto.randomUUID().slice(0, 8)}`);
  await mkdirs(dir);
  return dir;
}

/** Runs `body` with a new temp directory, and removes the directory after it. */
export async function withTempDir<T>(name: string, body: (dir: string) => Promise<T>): Promise<T> {
  const dir = await tempDir(name);
  try {
    return await body(dir);
  } finally {
    await remove(dir);
  }
}
