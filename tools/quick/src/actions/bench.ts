// Small measurements: the mini program of several compilers, and the compilers themselves. The
// sides take turns, so a change of the machine's load meets all of them.
import { cpSync, statSync } from "node:fs";
import { cpus, loadavg } from "node:os";
import { join } from "pathe";
import { z } from "zod";
import { type Stats, stats } from "../../../harness/src/lib/metrics";
import { compilers, stdFlags } from "../compiler";
import { root } from "../paths";
import { build, compilerSpec, errorText, level, MINI, passed, PROGRAMS, runner } from "../program";
import { CheckError, describe, type JobContext, type Ran } from "../worker";
import { define } from "./define";

const r1 = (n: number) => Number(n.toFixed(n < 10 ? 2 : 1));
const POLL = 2000;

/** Slower or faster only when the best and the middle run both say so by more than 5 percent. */
export function judge(base: Stats, now: Stats): string {
  const [a, b] = [now.min / base.min, now.median / base.median];
  const p = `${((a - 1) * 100).toFixed(0)}%`;
  if (a > 1.05 && b > 1.05) return `slower +${p}`;
  if (a < 0.95 && b < 0.95) return `faster ${p}`;
  return "same";
}

const loadNow = () => ({ load: Number(loadavg()[0]!.toFixed(1)), noisy: loadavg()[0]! > cpus().length * 0.75 });
const ok = (r: Ran, what: string) => {
  if (!passed(r)) throw new CheckError(`${what}: ${describe(r)}\n${errorText(r)}${r.stack ? `\n${r.stack}` : ""}`);
  return r;
};

export const benchQuick = define({
  name: "bench_quick",
  summary:
    "A small, quick measurement of generated code: ten short cases, the compilers taking turns, best and median time, peak memory and binary size. " +
    "The first compiler is the base of the comparison. twins adds the Rust and Go versions. For a real record use bench_full.",
  schema: {
    compilers: z.array(compilerSpec).min(1).max(4).default(["ref:HEAD", "current"]),
    target: z.enum(["macos-arm64", "macos-x64"]).default("macos-arm64"),
    level: level.default("-O3"),
    runs: z.number().int().min(3).max(30).default(7),
    twins: z.boolean().default(false),
  },
  async run(ctx, a) {
    const cs = await compilers(ctx, a.compilers);
    return ctx.lock("heavy", async () => {
      const load = loadNow();
      ctx.step("build");
      const sides: { name: string; argv: string[]; bytes: number; rss: number; times: Map<string, number[]> }[] = [];
      const add = (name: string, bin: string, argv = [bin]) => sides.push({ name, argv, bytes: statSync(bin).size, rss: 0, times: new Map() });
      for (const [i, c] of cs.entries()) {
        const bin = join(ctx.dir, `mini-${i}`);
        ok(await build(ctx, c, MINI, { target: a.target, level: a.level, out: bin }), `${c.spec} builds mini.xl`);
        const run = runner(a.target, bin, []);
        if ("skip" in run) throw new CheckError(run.skip);
        add(c.spec, bin, run.argv);
      }
      if (a.twins) {
        const [rustc, go] = [Bun.which("rustc"), Bun.which("go")];
        if (rustc) {
          ok(await ctx.exec([rustc, "-C", "opt-level=3", "--edition=2021", "-o", join(ctx.dir, "rust"), join(PROGRAMS, "mini.rs")]), "rustc");
          add("rust", join(ctx.dir, "rust"));
        }
        if (go) {
          ok(await ctx.exec([go, "build", "-trimpath", "-o", join(ctx.dir, "go"), join(PROGRAMS, "mini.go")], { idleMs: 0 }), "go");
          add("go", join(ctx.dir, "go"));
        }
      }
      ctx.step("measure");
      const sums = new Map<string, Set<string>>();
      for (let i = -1; i < a.runs; i++) for (const s of sides) {
        const r = ok(await ctx.exec(s.argv, { quiet: true, pollMs: POLL, timeoutMs: 60_000 }), s.name);
        s.rss = Math.max(s.rss, r.maxRss);
        for (const m of r.stdout.matchAll(/^case (\S+) (\d+) (\S+)/gm)) {
          sums.set(m[1]!, (sums.get(m[1]!) ?? new Set()).add(m[3]!));
          // The first round warms up.
          if (i >= 0) s.times.set(m[1]!, [...(s.times.get(m[1]!) ?? []), Number(m[2]) / 1e6]);
        }
      }
      const wrong = [...sums].filter(([, s]) => s.size > 1).map(([n]) => n);
      const base = sides[0]!;
      const cases = [...base.times.keys()].map((name) => {
        const of = sides.map((s) => stats(s.times.get(name) ?? []));
        return {
          case: name,
          ms: Object.fromEntries(sides.map((s, i) => [s.name, `${r1(of[i]!.min)} (${r1(of[i]!.median)})`])),
          ...(cs.length > 1 ? { change: Object.fromEntries(cs.slice(1).map((c, i) => [c.spec, judge(of[0]!, of[i + 1]!)])) } : {}),
        };
      });
      const slower = cases.filter((c) => Object.values(c.change ?? {}).some((v) => v.startsWith("slower"))).map((c) => c.case);
      const faster = cases.filter((c) => Object.values(c.change ?? {}).some((v) => v.startsWith("faster"))).map((c) => c.case);
      const parts = [
        wrong.length ? `CHECKSUMS DIFFER: ${wrong.join(", ")}` : "",
        cs.length > 1 ? `against ${base.name}: faster ${faster.join(", ") || "none"}; slower ${slower.join(", ") || "none"}` : `${cases.length} cases`,
        load.noisy ? `the machine was busy (load ${load.load}): do not trust small differences` : "",
      ];
      return {
        ok: wrong.length === 0,
        summary: parts.filter(Boolean).join("; "),
        data: { unit: "ms: best (median)", cases, binaryKb: Object.fromEntries(sides.map((s) => [s.name, r1(s.bytes / 1000)])), peakMb: Object.fromEntries(sides.map((s) => [s.name, r1(s.rss / 1048576)])), ...load },
      };
    });
  },
});

export const benchCompiler = define({
  name: "bench_compiler",
  summary:
    "How fast compilers compile: hello, the mini program and the compiler's own source; wall time, CPU time, peak memory. " +
    "current and ref:X are built by themselves first (`@2`), so the code they generate counts too.",
  schema: {
    compilers: z.array(compilerSpec).min(1).max(4).default(["ref:HEAD", "current"]),
    levels: z.array(level).min(1).default(["-O0", "-O3"]),
    runs: z.number().int().min(2).max(20).default(4),
    self: z.boolean().default(true).describe("also the compiler's own source, the longest part"),
  },
  async run(ctx, a) {
    const cs = await compilers(ctx, a.compilers.map((s) => (/^(current|ref:[^@]+)$/.test(s) ? `${s}@2` : s)));
    return ctx.lock("heavy", async () => {
      const load = loadNow();
      const std = await stdFlags(ctx);
      const inputs: [string, string][] = [["hello", join(PROGRAMS, "hello.xl")], ["mini", MINI]];
      if (a.self) {
        // A copy: the tree may change while we measure.
        cpSync(join(root, "src"), join(ctx.dir, "src"), { recursive: true });
        inputs.push(["self", join(ctx.dir, "src", "main.xl")]);
      }
      ctx.step("measure");
      const rows = [];
      for (const [name, file] of inputs) for (const l of a.levels) {
        const samples = cs.map(() => [] as Ran[]);
        for (let i = -1; i < a.runs; i++) for (const [k, c] of cs.entries()) {
          const r = ok(await ctx.exec([c.path, file, ...std, l, "-o", join(ctx.dir, "out")], { quiet: true, pollMs: POLL, cwd: ctx.dir }), `${c.spec} builds ${name}`);
          if (i >= 0) samples[k]!.push(r);
        }
        const wall = samples.map((s) => stats(s.map((r) => r.ms)));
        const cpu = samples.map((s) => stats(s.map((r) => r.cpuMs)));
        rows.push({
          build: `${name} ${l}`,
          ...Object.fromEntries(cs.map((c, k) => [c.spec, { wallMs: r1(wall[k]!.min), cpuMs: r1(cpu[k]!.min), peakMb: Math.round(Math.max(...samples[k]!.map((r) => r.maxRss)) / 1048576), ...(k ? { wall: judge(wall[0]!, wall[k]!), cpu: judge(cpu[0]!, cpu[k]!) } : {}) }])),
        });
      }
      return { ok: true, summary: `${rows.length} builds, best of ${a.runs}${load.noisy ? `; the machine was busy (load ${load.load}): do not trust small differences` : ""}`, data: { compilers: cs.map((c) => `${c.spec}: ${c.what}`), rows, ...load } };
    });
  },
});
