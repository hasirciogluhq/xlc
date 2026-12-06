// Directories and moves, through the Bun shell: its builtins run on Windows too.
import { $ } from "bun";

export async function mkdirs(dir: string): Promise<void> {
  await $`mkdir -p ${dir}`.quiet();
}

/** Removes a file or a directory tree; a missing one is no error. */
export async function remove(path: string): Promise<void> {
  await $`rm -rf ${path}`.quiet();
}

/** Renames `from` to `to`; both should be on one device. */
export async function move(from: string, to: string): Promise<void> {
  await $`mv ${from} ${to}`.quiet();
}
