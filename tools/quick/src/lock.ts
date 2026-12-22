// Locks between processes: an open exclusive transaction on an SQLite file. The kernel drops it
// when the holder dies, in whatever way, so a lock is never stale.
import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { join } from "pathe";
import { dirs } from "./paths";

/** `heavy`: one build, suite or measurement at a time. `cache`: the build cache is changed. */
export type LockName = "heavy" | "cache";

// The handles are kept here: a collected Database closes its file and drops the lock.
const held = new Map<LockName, { db: Database; depth: number }>();

/** Runs `body` while this process holds the lock. A holder may take it again. */
export async function withLock<T>(name: LockName, body: () => Promise<T>, onWait?: () => void): Promise<T> {
  let lock = held.get(name);
  if (!lock) {
    mkdirSync(dirs.locks, { recursive: true });
    const db = new Database(join(dirs.locks, `${name}.db`), { create: true });
    db.exec("PRAGMA busy_timeout = 0");
    for (let waited = false; ; ) {
      try {
        db.exec("BEGIN EXCLUSIVE");
        break;
      } catch (e) {
        if (!String((e as { code?: string }).code).startsWith("SQLITE_BUSY")) throw e;
        if (!waited) onWait?.();
        waited = true;
        await Bun.sleep(100);
      }
    }
    lock = { db, depth: 0 };
    held.set(name, lock);
  }
  lock.depth++;
  try {
    return await body();
  } finally {
    if (--lock.depth === 0) {
      held.delete(name);
      lock.db.close();
    }
  }
}
