// The harness's suites, narrowed to what changed, and `smoke`, a little of everything.
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "pathe";
import { z } from "zod";
import { compiler, harness, HOST_X64 } from "../compiler";
import type { Result } from "../job";
import { root } from "../paths";
import { ALL_TARGETS, compilerSpec, passed, runner } from "../program";
import { CheckError, describe, type JobContext, type Ran } from "../worker";
import { define } from "./define";
import { crossBuild, determinismOf, runVariants } from "./programs";

const cpu = z.array(z.enum(["arm64", "x64"])).min(1).default(["arm64"]).describe("x64: the suite again under Rosetta");
const jobs = z.number().int().min(1).max(16).default(4).describe("cases at a time");
const timeout = (s: number) => z.number().positive().default(s);

/** PATH without the folders that hold one of `tools`: Docker never runs here, Wine only when asked. */
function pathWithout(tools: string[]): string {
  return (Bun.env.PATH ?? "").split(":").filter((d) => d && !tools.some((t) => existsSync(join(d, t)))).join(":");
}

function suiteEnv(windows: boolean): Record<string, string> {
  const llvm = join(homedir(), ".cache", "xlc-win-llvm");
  return {
    PATH: pathWithout(windows ? ["docker"] : ["docker", "kr"]),
    ...(windows && !Bun.env.XLC_WIN_LLVM && existsSync(llvm) ? { XLC_WIN_LLVM: llvm } : {}),
  };
}

const plain = (s: string) => s.replace(/^\[\d\d:\d\d:\d\d\.\d+ [^\]]*\] /gm, "");

/** The failures of a suite and its summary line. */
function verdictOf(r: Ran, name: string): { ok: boolean; line: string; failures: string[] } {
  const lines = plain(`${r.stdout}\n${r.stderr}`).split("\n");
  const failures: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i]!.startsWith("FAIL")) continue;
    let text = lines[i]!;
    for (let k = i + 1; k < lines.length && k < i + 25 && !/^(ok|FAIL|skip|\.\.)\s/.test(lines[k]!); k++) text += `\n${lines[k]}`;
    failures.push(text.slice(0, 1800));
  }
  const line = lines.findLast((l) => /\d+ passed, \d+ failed/.test(l)) ?? (passed(r) ? `${name}: ok` : `${name}: ${describe(r)}`);
  if (!passed(r) && failures.length === 0) failures.push(lines.filter(Boolean).slice(-15).join("\n"));
  if (r.stack) failures.push(`it hung; threads:\n${r.stack}`);
  return { ok: passed(r), line, failures };
}

async function suite(
  ctx: JobContext,
  a: { compiler: string; cpu: ("arm64" | "x64")[]; timeout_s: number },
  args: (xlc: string) => string[],
  windows = false,
): Promise<Result> {
  const rows: ReturnType<typeof verdictOf>[] = [];
  for (const c of a.cpu) {
    const xlc = await compiler(ctx, a.compiler, c === "x64" ? HOST_X64 : undefined);
    await ctx.lock("heavy", async () => {
      const argv = args(xlc.path);
      ctx.step(`${argv[0]} on ${c}`);
      const r = await harness(ctx, argv, { env: suiteEnv(windows), timeoutMs: a.timeout_s * 1000, idleMs: 60_000 });
      const v = verdictOf(r, argv[0]!);
      rows.push({ ...v, line: `${c}: ${v.line}` });
    });
  }
  // A pattern that matches nothing is a mistake, not a pass.
  const empty = rows.some((r) => /\b0 passed, 0 failed/.test(r.line));
  return { ok: !empty && rows.every((r) => r.ok), summary: `${rows.map((r) => r.line).join("; ")}${empty ? " (no test matches)" : ""}`, data: { failures: rows.flatMap((r) => r.failures).slice(0, 12) } };
}

const patternsArg = z.array(z.string()).default([]).describe("run the tests whose path holds one of them");

export const unit = define({
  name: "unit",
  summary: "Unit tests of test/unit by pattern: only what a change touches. The whole suite needs all: true and is for the end of the work.",
  schema: { patterns: patternsArg, all: z.boolean().default(false), compiler: compilerSpec.default("current"), cpu, jobs, timeout_s: timeout(600) },
  positional: "patterns",
  run(ctx, a) {
    if (a.patterns.length === 0 && !a.all) throw new CheckError("give patterns, or all: true for the whole suite");
    return suite(ctx, a, (xlc) => ["unit", xlc, "-j", String(a.jobs), ...a.patterns]);
  },
});

export const e2e = define({
  name: "e2e",
  summary: "End-to-end tests by pattern (never the whole suite, never Docker). windows: also the rows that run with kr.",
  schema: { patterns: patternsArg, windows: z.boolean().default(false), compiler: compilerSpec.default("current"), cpu, jobs, timeout_s: timeout(600) },
  positional: "patterns",
  run(ctx, a) {
    if (a.patterns.length === 0) throw new CheckError("give patterns: the whole e2e suite runs in CI only");
    return suite(ctx, a, (xlc) => ["e2e", xlc, "-j", String(a.jobs), ...a.patterns], a.windows);
  },
});

export const native = define({
  name: "native",
  summary: "The instruction encoders against the system assembler: after a change under src/codegen/*/encode.",
  schema: { compiler: compilerSpec.default("released"), timeout_s: timeout(300) },
  run: (ctx, a) => suite(ctx, { ...a, cpu: ["arm64"] }, (xlc) => ["native", "--xlc", xlc]),
});

export const selfhost = define({
  name: "selfhost",
  summary: "The self-host fixpoint: the compiler builds itself twice with the same bytes, also with one thread and at -O0. The main check of a change to the compiler.",
  schema: { compiler: compilerSpec.default("current"), cpu, jobs, timeout_s: timeout(900) },
  run: (ctx, a) => suite(ctx, a, (xlc) => ["selfhost", "--only", "chain", "-j", String(a.jobs), xlc]),
});

const STEPS = ["tags", "levels", "hosts", "cross", "determinism", "fixpoint", "unit", "e2e"] as const;

export const smoke = define({
  name: "smoke",
  summary:
    "A little of everything, one after the other, before a commit: the comment tags, a build, the mini program at every level with the MIR verifier and on macOS arm64, macOS x64 and Windows x64, " +
    "objects for every target, thread determinism and the self-host fixpoint. steps chooses among them and adds the whole unit suite (unit) and the e2e tests of patterns (e2e): one call for the end of the work.",
  schema: {
    compiler: compilerSpec.default("current"),
    steps: z.array(z.enum(STEPS)).min(1).default(["tags", "levels", "hosts", "cross", "determinism", "fixpoint"]),
    cpu: cpu.describe("for fixpoint, unit and e2e; x64 runs under Rosetta"),
    jobs,
    patterns: z.array(z.string()).default([]).describe("the e2e tests to run"),
    windows: z.boolean().default(true),
  },
  async run(ctx, a) {
    const steps: { step: string; ok: boolean; summary: string; data?: unknown }[] = [];
    const one = async (step: string, body: () => Promise<Result>) => {
      let r: Result;
      try {
        r = await body();
      } catch (e) {
        if (!(e instanceof CheckError) || ctx.stopping) throw e;
        r = { ok: false, summary: e.message };
      }
      steps.push({ step, ok: r.ok, summary: r.summary, ...(r.ok ? {} : { data: r.data }) });
      return r.ok;
    };
    const c = { compilers: [a.compiler], flags: [] as string[], std: true };
    const program = { ...c, args: [], expect_exit: 0, repeat: 1, timeout_s: 30, idle_s: 15 };
    const wants = (s: (typeof STEPS)[number]) => a.steps.includes(s);
    if (wants("e2e") && a.patterns.length === 0) throw new CheckError("e2e needs patterns: the whole suite runs in CI only");
    const own = { compiler: a.compiler, cpu: a.cpu, timeout_s: 900 };
    const j = String(a.jobs);
    if (wants("tags")) await one("tags", async () => {
      const r = await ctx.exec(["sh", "scripts/tags.sh", "check"], { cwd: root });
      return { ok: passed(r), summary: `${r.stdout}${r.stderr}`.trim().slice(-600) };
    });
    // Without a compiler the rest says nothing.
    if (await one("build", async () => ({ ok: true, summary: (await compiler(ctx, a.compiler)).what }))) {
      const windows = a.windows && !("skip" in runner("windows-x64", "x.exe", []));
      if (wants("levels")) await one("levels",() => runVariants(ctx, { ...program, targets: ["macos-arm64"], levels: ["-O0", "-O1", "-O2", "-O3"], flags: ["--verify-mir"] }, MINI_FILE));
      if (wants("hosts")) await one("hosts",() => runVariants(ctx, { ...program, targets: ["macos-arm64", "macos-x64", ...(windows ? (["windows-x64"] as const) : [])], levels: ["-O0", "-O3"] }, MINI_FILE));
      if (wants("cross")) await one("cross",() => crossBuild(ctx, { ...c, targets: ALL_TARGETS, levels: ["-O0", "-O3"] }));
      if (wants("determinism")) await one("determinism",() => determinismOf(ctx, { compiler: a.compiler, jobs: [1, 8], repeat: 2, target: "macos-arm64", level: "-O3" }));
      if (wants("fixpoint")) await one("fixpoint", () => suite(ctx, own, (xlc) => ["selfhost", "--only", "chain", "-j", j, xlc]));
      if (wants("unit")) await one("unit", () => suite(ctx, own, (xlc) => ["unit", xlc, "-j", j]));
      if (wants("e2e")) await one("e2e", () => suite(ctx, own, (xlc) => ["e2e", xlc, "-j", j, ...a.patterns]));
    }
    const bad = steps.filter((s) => !s.ok);
    return { ok: bad.length === 0, summary: bad.length ? `fails: ${bad.map((s) => s.step).join(", ")}` : `${steps.length} steps pass`, data: { steps } };
  },
});

const MINI_FILE = join(root, "tools", "quick", "programs", "mini.xl");
