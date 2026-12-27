// `bun test tools/harness/src/commands/run`
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "pathe";
import { Xlc } from "../../lib/cmd";
import { cachedProgram } from "./cache";

let dir = "";
let xlc: Xlc;
const put = (name: string, text: string) => writeFile(join(dir, name), text);
const place = (flags: string[] = []) => cachedProgram(xlc, join(dir, "a.xl"), ["-M", "std=/std"], flags);

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "run-cache-"));
  xlc = new Xlc(join(dir, "compiler"));
  await put("compiler", "1");
  await put("a.xl", 'import "b" as b');
  await put("b.xl", "export fn two() -> i32 { return 2 }");
});
afterEach(() => rm(dir, { recursive: true, force: true }));

test("the same program has the same place; each input changes it", async () => {
  const first = await place();
  expect(first).toBeDefined();
  expect(await place()).toBe(first);
  const others = [await place(["-O3"])];
  await put("b.xl", "export fn two() -> i32 { return 3 }");
  others.push(await place());
  await put("compiler", "2");
  others.push(await place());
  expect(new Set([first, ...others]).size).toBe(4);
});

test("a program that may read files outside its folder has no place", async () => {
  expect(await place(["-M"])).toBeUndefined();
  expect(await place(["--unit"])).toBeUndefined();
  await put("b.xl", 'import "../c" as c');
  expect(await place()).toBeUndefined();
});
