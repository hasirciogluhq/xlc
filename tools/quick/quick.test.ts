// The controls of tools/quick itself: hangs, stops, lost workers and calls at the same time.
// `bun test tools/quick`, on a Mac.
import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "pathe";

// Before the modules read it: the tests keep a state directory of their own.
const state = mkdtempSync(join(tmpdir(), "quick-test-"));
process.env.XLC_QUICK_STATE = state;
const { ended, listJobs, readJob, readOutput, startJob, stopJob, waitJob } = await import("./src/job");
const { processes } = await import("./src/procs");
afterAll(() => rmSync(state, { recursive: true, force: true }));

const SPIN = "@entry fn main() -> i32 {\n    local x: u64 = 1\n    while x != 0 { x = x * 3 | 1 }\n    return 0\n}\n";
// select(2) without descriptors and without a time never returns.
const STUCK = 'from "std/io" import println\n@entry fn main() -> i32 {\n    println("before")\n    syscall(93, 0, 0, 0, 0, 0)\n    return 0\n}\n';
const one = { compilers: ["released"], levels: ["-O0"] };
const go = async (args: object, action = "run") => waitJob(startJob(action, args), 60_000);
const why = (j: Awaited<ReturnType<typeof go>>) => JSON.stringify(j.result?.data ?? j.error);
const until = async (f: () => boolean) => {
  for (let i = 0; i < 200 && !f(); i++) await Bun.sleep(50);
  expect(f()).toBe(true);
};
const named = async (id: string) => (await processes()).filter((p) => p.command.includes(id));

test("a busy loop and a program that waits are told apart", async () => {
  const spin = await go({ ...one, source: SPIN, timeout_s: 2 });
  expect(spin.state).toBe("failed");
  expect(why(spin)).toContain("endless loop");
  const stuck = await go({ ...one, source: STUCK, idle_s: 2 });
  expect(stuck.state).toBe("failed");
  expect(why(stuck)).toContain("stuck");
  expect(readOutput(stuck.id).text).toContain("before");
}, 60_000);

test("a stopped job leaves no process", async () => {
  const id = startJob("run", { ...one, source: SPIN, timeout_s: 60 });
  await until(() => readJob(id).live?.label.includes("macos") ?? false);
  expect((await stopJob(id)).state).toBe("stopped");
  expect(await named(id)).toEqual([]);
}, 60_000);

test("a killed worker makes the job lost, frees its locks, and stop ends its program", async () => {
  const id = startJob("run", { ...one, source: SPIN, timeout_s: 60 });
  await until(() => !!readJob(id).live?.start && readJob(id).step === "run");
  process.kill(readJob(id).pid!, "SIGKILL");
  await until(() => readJob(id).state === "lost");
  expect((await named(id)).length).toBeGreaterThan(0);
  await stopJob(id);
  await until(() => ended(readJob(id)));
  expect(await named(id)).toEqual([]);
  expect((await go({ ...one, source: "@entry fn main() -> i32 { return 0 }\n" })).state).toBe("ok");
}, 60_000);

test("jobs started at once build the tree once and all end well", async () => {
  const ids = Array.from({ length: 6 }, () => startJob("build", { compiler: "current" }));
  const jobs = await Promise.all(ids.map((id) => waitJob(id, 100_000)));
  expect(jobs.map((j) => j.state)).toEqual(ids.map(() => "ok"));
  expect(new Set(jobs.map((j) => j.result!.summary)).size).toBe(1);
  expect(ids.filter((id) => readOutput(id).text.includes("harness/main.ts build")).length).toBe(1);
  expect(listJobs().length).toBeGreaterThanOrEqual(6);
}, 120_000);
