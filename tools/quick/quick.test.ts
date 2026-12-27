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
const { diskRefusal } = await import("./src/disk");
const { leastPasses, readPasses } = await import("./src/passes");
const { readProofs } = await import("./src/proofs");
const { processes } = await import("./src/procs");
const { usageOf } = await import("./src/usage");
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

const proof = (claim: string) => `from "std/testing" import assert\n@proof fn halves() {\n    local a = __builtin_any<u32>()\n    assert!(${claim})\n}\n`;

test("prove tells a proof that holds from one that fails, and refuses a program without one", async () => {
  const [holds, fails, none] = await Promise.all([proof("a / 2 <= a"), proof("a / 2 < a"), "fn f() {}\n"].map((source) => go({ source, compiler: "released" }, "prove")));
  expect(holds!.state).toBe("ok");
  expect(fails!.state).toBe("failed");
  expect(why(fails!)).toContain("E0796");
  expect(none!.state).toBe("failed");
  expect(why(none!)).toContain("no proof");
}, 120_000);

test("usage counts the ended jobs per check and their errors", () => {
  const job = (action: string, state: "ok" | "failed" | "running", ms: number, error?: string) => ({ id: "x", action, args: {}, state, startedAt: 1000, endedAt: state === "running" ? undefined : 1000 + ms, error });
  const built = "-- harness build: exit 0, 1500 ms\n-- harness build: exit 1, 500 ms\n";
  const u = usageOf([
    { job: job("run", "ok", 1000), log: built },
    { job: job("run", "failed", 3000, "bad\nmore"), log: "" },
    { job: job("run", "failed", 2000, "bad"), log: "" },
    { job: job("unit", "failed", 10_000, "worse"), log: "" },
    { job: job("unit", "running", 0), log: built },
  ]);
  expect(u.checks).toEqual([
    { name: "unit", runs: 1, failed: 1, median_s: 10, total_s: 10, builds: 0, build_s: 0 },
    { name: "run", runs: 3, failed: 2, median_s: 2, total_s: 6, builds: 1, build_s: 2 },
  ]);
  expect(u.errors).toEqual([
    { check: "run", error: "bad", count: 2 },
    { check: "unit", error: "worse", count: 1 },
  ]);
});

test("the lines of --time-passes are read, and the least time of several builds is kept", () => {
  const a = readPasses("time-passes:\n  load                    317.1 ms\n  opt/gvn                 772.8 ms  (7515 bodies changed)\n");
  expect([...a]).toEqual([["load", { ms: 317.1, changed: undefined }], ["opt/gvn", { ms: 772.8, changed: 7515 }]]);
  const b = readPasses("  load   300.0 ms\n  opt/apart   0.1 ms  (0 bodies changed)\n");
  expect([...leastPasses([a, b])].map(([n, p]) => [n, p.ms])).toEqual([["load", 300], ["opt/gvn", 772.8], ["opt/apart", 0.1]]);
});

test("a full disk stops the checks, but not the ones that look or clean", () => {
  expect(diskRefusal("unit", 0.4)).toContain("0.4 GB");
  expect(diskRefusal("unit", 5)).toBeUndefined();
  expect(diskRefusal("clean", 0)).toBeUndefined();
});

test("dump passes shows whether a pass does anything", async () => {
  const j = await go({ kind: "passes", compiler: "released", source: "@entry fn main(argc: i32, argv: **u8) -> i32 {\n    local a = argc * 2\n    local b = a\n    return b - a\n}\n" }, "dump");
  expect(j.state).toBe("ok");
  expect(j.result!.summary).toMatch(/^[1-9]\d* of \d+ passes/);
}, 60_000);

test("bench_quick refuses a program that bench/cmp does not have", async () => {
  const j = await go({ programs: ["nothing"], compilers: ["released"] }, "bench_quick");
  expect(j.state).toBe("failed");
  expect(j.error).toContain("no program nothing");
}, 60_000);

test("the lines of --verify are read", () => {
  const r = readProofs("proof a: ok (3 checks)\nfn b: fails\nproof c: ok (1 checks), but no input gets to its end\n2 of 3 proved\n");
  expect(r).toEqual({ proved: 2, total: 3, open: ["fn b: fails"], vacuous: ["proof c: ok (1 checks), but no input gets to its end"] });
});
