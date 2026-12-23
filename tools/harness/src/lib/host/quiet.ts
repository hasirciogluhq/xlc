// How busy the machine is, from the CPU times of every core, and waiting until it is not.
import { cpus } from "node:os";

/** The builds that may run at once beside each other: at most half of the cores work. */
export const BUILD_SLOTS = Math.max(1, Math.floor(cpus().length / 2) - 1);
/** The threads of one xlc that runs alone: a quarter of the cores stays free. */
export const BUILD_THREADS = Math.max(1, Math.floor(cpus().length * 0.75));

function times(): { busy: number; all: number } {
  let busy = 0, all = 0;
  for (const { times: t } of cpus()) {
    const b = t.user + t.nice + t.sys + t.irq;
    busy += b;
    all += b + t.idle;
  }
  return { busy, all };
}

/** The share of all cores that worked during the next `ms`, 0 to 1. */
export async function cpuBusy(ms = 200): Promise<number> {
  const a = times();
  await Bun.sleep(ms);
  const b = times();
  return b.all > a.all ? (b.busy - a.busy) / (b.all - a.all) : 0;
}

/** Waits until less than `limit` of the machine works, at most `maxMs`; the share at the end. */
export async function waitQuiet(maxMs = 20_000, limit = 0.25): Promise<number> {
  const until = Date.now() + maxMs;
  for (;;) {
    const busy = await cpuBusy();
    if (busy < limit || Date.now() >= until) return busy;
    await Bun.sleep(300);
  }
}
