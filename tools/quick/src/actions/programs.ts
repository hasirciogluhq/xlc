// Checks of single programs: run, check, dump, asm, cross, determinism.
import { readFileSync, statSync } from "node:fs";
import { join } from "pathe";
import { z } from "zod";
import { compiler, compilers, type Compiler } from "../compiler";
import type { Result } from "../job";
import { readPasses } from "../passes";
import {
  ALL_TARGETS, build, compilerSpec, errorText, exeSuffix, flags, level, MINI, passed, runner, sourceArgs, sourceFile,
  std, type Target, target, withoutTimes,
} from "../program";
import { CheckError, describe, type JobContext } from "../worker";
import { define } from "./define";

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}\n... (${s.length - n} more characters in the log)` : s);
const hashFile = (f: string) => new Bun.CryptoHasher("sha256").update(readFileSync(f)).digest("hex").slice(0, 16);

export interface RunArgs {
  source?: string;
  file?: string;
  compilers: string[];
  targets: Target[];
  levels: string[];
  flags: string[];
  std: boolean;
  args: string[];
  stdin?: string;
  expect_stdout?: string;
  expect_exit: number;
  repeat: number;
  timeout_s: number;
  idle_s: number;
}

interface Row {
  variant: string;
  ok: boolean;
  why?: string;
  runMs?: number;
  peakMb?: number;
  bytes?: number;
}

/** Builds and runs a program in every variant; all must behave the same. */
export async function runVariants(ctx: JobContext, a: RunArgs, fallback?: string): Promise<Result> {
  const file = sourceFile(ctx, a, fallback);
  const rows: Row[] = [];
  const bins: { variant: string; bin: string; argv: string[]; marker?: string; row: Row }[] = [];
  const cs = await compilers(ctx, a.compilers);
  await ctx.lock("heavy", async () => {
    ctx.step("build");
    for (const [ci, c] of cs.entries()) for (const t of a.targets) for (const l of a.levels) {
      const variant = [cs.length > 1 ? c.spec : "", t, l].filter(Boolean).join(" ");
      const bin = join(ctx.dir, `${ctx.job.id}-${ci}-${t}${l}${exeSuffix(t)}`);
      const row: Row = { variant, ok: true };
      rows.push(row);
      const b = await build(ctx, c, file, { target: t, level: l, flags: a.flags, std: a.std, out: bin });
      if (!passed(b)) {
        Object.assign(row, { ok: false, why: `build: ${describe(b)}\n${errorText(b)}${b.stack ? `\n${b.stack}` : ""}` });
        continue;
      }
      row.bytes = statSync(bin).size;
      const r = runner(t, bin, a.args);
      if ("skip" in r) row.why = r.skip;
      else bins.push({ variant, bin, argv: r.argv, marker: r.marker, row });
    }
  });
  ctx.step("run");
  let first: { variant: string; stdout: string } | undefined;
  for (const b of bins) {
    for (let i = 0; i < a.repeat && b.row.ok; i++) {
      const r = await ctx.exec(b.argv, { label: b.variant, marker: b.marker, cwd: ctx.dir, stdin: a.stdin, timeoutMs: a.timeout_s * 1000, idleMs: a.idle_s * 1000 });
      const nth = a.repeat > 1 ? `run ${i + 1}: ` : "";
      const out = withoutTimes(r.stdout);
      b.row.runMs = Math.round(Math.min(b.row.runMs ?? Infinity, r.ms));
      b.row.peakMb = Math.round(r.maxRss / 1048576);
      first ??= { variant: b.variant, stdout: out };
      const fail = (why: string) => Object.assign(b.row, { ok: false, why: `${nth}${why}` });
      if (r.verdict !== "exit" || r.code !== a.expect_exit) {
        fail(`${describe(r)}, expected exit ${a.expect_exit}\n${cut(errorText(r), 1200)}${r.stack ? `\nthreads:\n${r.stack}` : ""}`);
      } else if (a.expect_stdout !== undefined && out.trimEnd() !== withoutTimes(a.expect_stdout).trimEnd()) {
        fail(`stdout is not the expected text:\n${cut(out, 800)}`);
      } else if (out !== first.stdout) {
        fail(`stdout differs from ${first.variant}:\n${firstDifference(first.stdout, out)}`);
      }
    }
  }
  const bad = rows.filter((r) => !r.ok);
  const ran = bins.length;
  return {
    ok: bad.length === 0,
    summary: bad.length
      ? `${bad.length} of ${rows.length} variants fail: ${bad.map((r) => r.variant).join(", ")}`
      : `${rows.length} variants build, ${ran} run${ran > 1 || a.repeat > 1 ? " and print the same" : ""}`,
    data: { stdout: cut(first?.stdout ?? "", 1500), variants: rows },
  };
}

function firstDifference(a: string, b: string): string {
  const [x, y] = [a.split("\n"), b.split("\n")];
  const i = x.findIndex((l, k) => l !== y[k]);
  const k = i < 0 ? x.length : i;
  return `line ${k + 1}\n  - ${x[k] ?? "(end)"}\n  + ${y[k] ?? "(end)"}`;
}

export const run = define({
  name: "run",
  summary:
    "The main quick test: build a small program and run it in every combination of compilers, targets and levels; all must exit and print the same (the times of `case` lines aside). " +
    "macOS x64 runs under Rosetta and Windows x64/x86 with kr; the other targets are only built. " +
    "A hang is told apart (stuck: no CPU use; spinning: busy) with the stacks of its threads. repeat finds flaky results. " +
    "For a server or a long program use timeout_s, idle_s 0 and wait_s 0, then follow it with job_log and end it with job_stop.",
  schema: {
    ...sourceArgs,
    compilers: z.array(compilerSpec).min(1).default(["current"]),
    targets: z.array(target).min(1).default(["macos-arm64"]),
    levels: z.array(level).min(1).default(["-O0", "-O3"]),
    flags,
    std,
    args: z.array(z.string()).default([]).describe("arguments of the program"),
    stdin: z.string().optional(),
    expect_stdout: z.string().optional(),
    expect_exit: z.number().int().default(0),
    repeat: z.number().int().min(1).max(1000).default(1),
    timeout_s: z.number().positive().max(86400).default(20),
    idle_s: z.number().min(0).default(10).describe("end it after this long without output and CPU use; 0: never"),
  },
  positional: "file",
  run: (ctx, a) => runVariants(ctx, a),
});

export const check = define({
  name: "check",
  summary: "Front end only (`xlc --check`): the diagnostics of a program. With expect, the codes must be exactly those.",
  schema: {
    ...sourceArgs,
    compiler: compilerSpec.default("current"),
    expect: z.array(z.string()).optional().describe("the codes to expect, such as E0716; [] for none"),
    flags,
    std: std.default(false),
  },
  positional: "file",
  async run(ctx, a) {
    const c = await compiler(ctx, a.compiler);
    const file = sourceFile(ctx, a);
    const r = await build(ctx, c, file, { flags: ["--check", ...a.flags], std: a.std, out: join(ctx.dir, "none") });
    if (r.verdict !== "exit" || r.code > 1) return { ok: false, summary: `the compiler: ${describe(r)}`, data: { output: errorText(r, 4000), stack: r.stack } };
    const text = errorText(r, 6000);
    const codes = [...new Set([...`${r.stdout}${r.stderr}`.matchAll(/(?:error|warning)\[([EW]\d+)\]/g)].map((m) => m[1]!))].sort();
    const want = a.expect && [...new Set(a.expect)].sort();
    const ok = want ? want.join() === codes.join() : r.code === 0;
    return {
      ok,
      summary: `${codes.length ? codes.join(", ") : r.code === 0 ? "no diagnostics" : "refused without a code"}${want && !ok ? `; expected ${want.join(", ") || "none"}` : ""}`,
      data: { output: text },
    };
  },
});

/** The blocks of a dump: a line at the margin and the lines below it. */
function blocks(text: string, pattern: string | undefined): string[] {
  const out: string[] = [];
  for (const line of text.split("\n")) {
    if (/^\S/.test(line) || out.length === 0) out.push(line);
    else out[out.length - 1] += `\n${line}`;
  }
  const re = pattern ? new RegExp(pattern) : undefined;
  return out.filter((b) => b.trim() && (!re || re.test(b.split("\n")[0]!)));
}

/** One line of a function's MIR: its name, its lines and its calls with their counts. */
function callsOf(block: string): string {
  const [head, ...lines] = block.split("\n");
  const calls = new Map<string, number>();
  for (const l of lines) {
    const name = /(?:^|= |\s)(?:call|drop) (.+?)(?:\(| ->|$)/.exec(l)?.[1];
    if (name) calls.set(name, (calls.get(name) ?? 0) + 1);
  }
  const list = [...calls].sort((x, y) => y[1] - x[1]).map(([n, c]) => (c > 1 ? `${n} x${c}` : n));
  return `${head} [${lines.length} lines]${list.length ? `: ${list.join(", ")}` : ""}`;
}

export const dump = define({
  name: "dump",
  summary:
    "What the compiler makes of a program between the source and the machine code: ast, expanded, hir, mir (after a pass) or layout. " +
    "calls: the calls each function still makes after the optimizer (or after pass), and the size of its MIR: what was not inlined. " +
    "passes: how many functions each optimizer pass changed: whether a pass does anything to a program at all.",
  schema: {
    ...sourceArgs,
    kind: z.enum(["ast", "expanded", "hir", "mir", "calls", "layout", "passes"]).default("mir"),
    pass: z.string().optional().describe("mir: the pass after which it is printed; `opt`: optimized"),
    function: z.string().optional().describe("a regular expression on the first line of a block, such as `fn main`"),
    compiler: compilerSpec.default("current"),
    level: level.default("-O3"),
    flags,
    std: std.default(false),
  },
  positional: "file",
  async run(ctx, a) {
    const c = await compiler(ctx, a.compiler);
    const pass = a.pass ?? (a.kind === "calls" ? "opt" : undefined);
    const kind = a.kind === "passes" ? "--time-passes" : a.kind === "mir" || a.kind === "calls" ? `--dump-mir${pass ? `=${pass}` : ""}` : `--dump-${a.kind}`;
    const r = await build(ctx, c, sourceFile(ctx, a), { level: a.level, flags: [kind, ...a.flags], std: a.std, out: join(ctx.dir, "none") });
    if (!passed(r)) return { ok: false, summary: `the compiler: ${describe(r)}`, data: { output: errorText(r, 4000), stack: r.stack } };
    if (a.kind === "passes") {
      const all = [...readPasses(r.stderr)].flatMap(([name, p]) => (p.changed === undefined ? [] : [[name.replace("opt/", ""), p.changed] as const]));
      const did = all.filter(([, n]) => n > 0);
      return {
        ok: all.length > 0,
        summary: `${did.length} of ${all.length} passes changed something`,
        data: { changed: Object.fromEntries(did), nothing: all.filter(([, n]) => n === 0).map(([name]) => name).join(", ") },
      };
    }
    const found = blocks(r.stdout, a.function);
    if (a.kind === "calls") {
      const rows = found.filter((b) => b.startsWith("fn ")).map(callsOf);
      return { ok: rows.length > 0, summary: `${rows.length} functions`, data: { text: cut(rows.join("\n"), 12000) } };
    }
    return { ok: found.length > 0, summary: `${found.length} blocks`, data: { text: cut(found.join("\n"), 12000) } };
  },
});

export const asm = define({
  name: "asm",
  summary:
    "The machine code of functions, and how many instructions each compiler makes of them. " +
    "Judge a change of the code generator with this, comparing for example current and ref:HEAD, before any timing.",
  schema: {
    ...sourceArgs,
    function: z.string().describe("a regular expression on the symbol name"),
    compilers: z.array(compilerSpec).min(1).default(["current"]),
    target: target.default("macos-arm64"),
    level: level.default("-O3"),
    flags,
    std,
  },
  positional: "file",
  async run(ctx, a) {
    const tool = Bun.which("objdump");
    if (!tool) throw new CheckError("no objdump on PATH");
    const file = sourceFile(ctx, a);
    const re = new RegExp(a.function);
    const counts: Record<string, Record<string, number>> = {};
    const texts: Record<string, string> = {};
    for (const [i, c] of (await compilers(ctx, a.compilers)).entries()) {
      const obj = join(ctx.dir, `${i}.o`);
      const b = await build(ctx, c, file, { target: a.target, level: a.level, flags: ["--emit=obj", ...a.flags], std: a.std, out: obj });
      if (!passed(b)) return { ok: false, summary: `${c.spec} does not build it: ${describe(b)}`, data: { output: errorText(b, 4000), stack: b.stack } };
      const d = await ctx.exec([tool, "-d", "--no-show-raw-insn", obj], { quiet: true });
      if (!passed(d)) throw new CheckError(`objdump: ${errorText(d)}`);
      let text = "";
      for (const part of d.stdout.split(/^(?=[0-9a-f]+ <.*>:$)/m)) {
        const name = /^[0-9a-f]+ <(.*)>:/.exec(part)?.[1];
        if (!name || !re.test(name)) continue;
        const lines = part.trimEnd().split("\n").slice(1).filter((l) => l.trim());
        (counts[name] ??= {})[c.spec] = lines.length;
        text += `${name}:\n${lines.map((l) => l.replace(/\s*[;#] =.*$/, "").replace(/\t/g, " ").trimEnd()).join("\n")}\n`;
      }
      texts[c.spec] = cut(text, 12000 / a.compilers.length);
    }
    const names = Object.keys(counts);
    const same = a.compilers.length > 1 && new Set(Object.values(texts)).size === 1;
    return {
      ok: names.length > 0,
      summary: names.length === 0 ? `no symbol matches ${a.function} (it may be inlined)` : `${names.length} functions${same ? ", the same code from every compiler" : ""}`,
      data: { instructions: counts, code: same ? Object.values(texts)[0] : texts },
    };
  },
});

export interface CrossArgs {
  source?: string;
  file?: string;
  compilers: string[];
  targets: Target[];
  levels: string[];
  flags: string[];
  std: boolean;
}

/** Objects of a program for many targets; two compilers must write the same bytes. */
export async function crossBuild(ctx: JobContext, a: CrossArgs): Promise<Result> {
  const file = sourceFile(ctx, a, MINI);
  const cs = await compilers(ctx, a.compilers);
  const failed: { variant: string; why: string }[] = [];
  const differ: string[] = [];
  let built = 0;
  await ctx.lock("heavy", async () => {
    ctx.step("cross");
    const obj = join(ctx.dir, "prog.o");
    for (const t of a.targets) for (const l of a.levels) {
      const hashes: string[] = [];
      for (const c of cs) {
        const b = await build(ctx, c, file, { target: t, level: l, flags: ["--emit=obj", ...a.flags], std: a.std, out: obj });
        if (!passed(b)) failed.push({ variant: `${c.spec} ${t} ${l}`, why: `${describe(b)}\n${errorText(b, 600)}` });
        else {
          built++;
          hashes.push(hashFile(obj));
        }
      }
      if (new Set(hashes).size > 1) differ.push(`${t} ${l}`);
    }
  });
  const ok = failed.length === 0 && differ.length === 0;
  const parts = [`${built} objects built`, failed.length ? `${failed.length} fail` : "", cs.length > 1 ? (differ.length ? `${differ.length} differ` : "all the same bytes") : ""];
  return { ok, summary: parts.filter(Boolean).join(", "), data: { failed, differ } };
}

export const cross = define({
  name: "cross",
  summary:
    "Build objects of a program (default: the mini program) for every target. With two compilers their output must be the same bytes: " +
    "the check for a change that must not alter the generated code, such as [ref:HEAD, current].",
  schema: {
    ...sourceArgs,
    compilers: z.array(compilerSpec).min(1).max(2).default(["current"]),
    targets: z.array(target).min(1).default(ALL_TARGETS),
    levels: z.array(level).min(1).default(["-O0", "-O3"]),
    flags,
    std,
  },
  positional: "file",
  run: (ctx, a) => crossBuild(ctx, a),
});

export interface DeterminismArgs {
  source?: string;
  file?: string;
  compiler: string;
  jobs: number[];
  repeat: number;
  target: Target;
  level: string;
}

export async function determinismOf(ctx: JobContext, a: DeterminismArgs): Promise<Result> {
  const file = sourceFile(ctx, a, MINI);
  const c: Compiler = await compiler(ctx, a.compiler);
  const seen = new Map<string, string[]>();
  const failed: string[] = [];
  await ctx.lock("heavy", async () => {
    ctx.step("determinism");
    const obj = join(ctx.dir, "prog.o");
    for (let i = 0; i < a.repeat; i++) for (const j of a.jobs) {
      const b = await build(ctx, c, file, { target: a.target, level: a.level, flags: ["--emit=obj", "-j", String(j)], out: obj });
      const run = `-j ${j} #${i + 1}`;
      if (!passed(b)) failed.push(`${run}: ${describe(b)}\n${errorText(b, 600)}${b.stack ? `\n${b.stack}` : ""}`);
      else seen.set(hashFile(obj), [...(seen.get(hashFile(obj)) ?? []), run]);
    }
  });
  const ok = failed.length === 0 && seen.size === 1;
  return { ok, summary: ok ? `${a.repeat * a.jobs.length} builds, the same bytes` : `${seen.size} different outputs, ${failed.length} failures`, data: ok ? undefined : { outputs: Object.fromEntries(seen), failed } };
}

export const determinism = define({
  name: "determinism",
  summary: "Find races in the compiler: build one program again and again with different thread counts. Every output must be the same bytes, with no crash and no hang.",
  schema: {
    ...sourceArgs,
    compiler: compilerSpec.default("current"),
    jobs: z.array(z.number().int().min(1).max(64)).min(1).default([1, 2, 8]).describe("the thread counts (`-j`)"),
    repeat: z.number().int().min(1).max(200).default(4),
    target: target.default("macos-arm64"),
    level: level.default("-O3"),
  },
  positional: "file",
  run: (ctx, a) => determinismOf(ctx, a),
});
