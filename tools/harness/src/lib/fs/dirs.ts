// Directories and moves, through the Bun shell: its builtins run on Windows too.
import { rm } from "node:fs/promises";
import { $ } from "bun";

export async function mkdirs(dir: string): Promise<void> {
  await $`mkdir -p ${dir}`.quiet();
}

/** How often `remove` tries, and the wait before the next try grows by this much each time. */
const REMOVE_TRIES = 10;
const REMOVE_STEP_MS = 100;

/**
 * Removes a file or a directory tree; a missing one is no error. Windows keeps a program that
 * just ran locked for a moment (the image section, a virus scan), so a removal that fails is
 * tried again, waiting a little longer each time, before the error is thrown.
 */
export async function remove(path: string): Promise<void> {
  for (let i = 1; ; i++) {
    try {
      await rm(path, { recursive: true, force: true });
      return;
    } catch (e) {
      if (i >= REMOVE_TRIES) throw e;
      await Bun.sleep(i * REMOVE_STEP_MS);
    }
  }
}

/** Renames `from` to `to`; both should be on one device. */
export async function move(from: string, to: string): Promise<void> {
  await $`mv ${from} ${to}`.quiet();
}
