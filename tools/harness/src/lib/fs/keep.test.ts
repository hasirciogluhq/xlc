// `bun test tools/harness/src/lib/fs`
import { expect, test } from "bun:test";
import { mkdtemp, readdir, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "pathe";
import { dropOld } from "./keep";

test("the entries used longest ago go; the newest and those in use stay", async () => {
  const dir = await mkdtemp(join(tmpdir(), "keep-"));
  try {
    const now = Date.now();
    const add = async (name: string, minutes: number) => {
      await writeFile(join(dir, name), "");
      const at = new Date(now - minutes * 60_000);
      await utimes(join(dir, name), at, at);
    };
    // Ten in use, then two old ones, and a file with another prefix.
    for (let i = 0; i < 10; i++) await add(`std-new${i}.xlu`, i);
    await add("std-old.xlu", 90);
    await add("std-dead.xlu.1234.tmp", 90);
    await add("other", 90);
    await dropOld(dir, "std-", 8, now);
    const left = await readdir(dir);
    expect(left.length).toBe(11);
    expect(left).toContain("other");
    expect(left.filter((n) => n.includes("old") || n.includes("dead"))).toEqual([]);
    // Old ones stay while they are among the newest.
    for (let i = 0; i < 10; i++) await rm(join(dir, `std-new${i}.xlu`));
    await add("std-old.xlu", 90);
    await dropOld(dir, "std-", 8, now);
    expect((await readdir(dir)).sort()).toEqual(["other", "std-old.xlu"]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
