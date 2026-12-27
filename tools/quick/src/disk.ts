// Free disk space. A full disk loses jobs: neither their record nor their output can be written.
import { statfsSync } from "node:fs";
import { root } from "./paths";

/** Below this no check starts, except the ones that look or clean. */
export const MIN_FREE_GB = 1;
const RUN_ANYWAY: readonly string[] = ["clean", "doctor", "usage"];

export function freeGb(): number {
  const s = statfsSync(root);
  return Number(((s.bavail * s.bsize) / 1e9).toFixed(1));
}

/** Why `action` must not start with `free` GB left, or undefined. */
export function diskRefusal(action: string, free: number): string | undefined {
  if (free >= MIN_FREE_GB || RUN_ANYWAY.includes(action)) return undefined;
  return `only ${free} GB of disk are free, ${MIN_FREE_GB} GB are needed: run clean with builds, or free space elsewhere`;
}
