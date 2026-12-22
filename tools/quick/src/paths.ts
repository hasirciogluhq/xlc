// The state directory, .mcp/ (ignored by git): logs/JOB for each job, build/ for what is built.
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "pathe";
import { root } from "../../harness/src/lib/paths";

export { root };

const state = Bun.env.XLC_QUICK_STATE ? resolve(Bun.env.XLC_QUICK_STATE) : join(root, ".mcp");

export const dirs = {
  state,
  logs: join(state, "logs"),
  build: join(state, "build"),
  /** The compilers, one folder per key of what made them. */
  compilers: join(state, "build", "xlc"),
  /** The sources of a git ref, one folder per commit. */
  refs: join(state, "build", "ref"),
  /** Scratch space, one folder per job. */
  jobs: join(state, "build", "jobs"),
  locks: join(state, "build", "locks"),
} as const;

export const logDir = (id: string) => join(dirs.logs, id);
export const scratchDir = (id: string) => join(dirs.jobs, id);
export const harnessMain = join(root, "tools", "harness", "main.ts");

/** Writes a file in one step, so that a reader sees the old text or the new one. */
export function writeWhole(file: string, text: string): void {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, text);
  renameSync(tmp, file);
}
