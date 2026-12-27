// Small measurements: the mini program of several compilers, and the compilers themselves. The
// sides take turns, so a change of the machine's load meets all of them.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, statSync } from "node:fs";
import { dirname, join } from "pathe";
import { z } from "zod";
import type { Lang } from "../../../harness/src/commands/bench/compare/measure";
import { cc, go, MODE_FLAGS, type Mode, modeText, python, rustc } from "../../../harness/src/lib/cmd";
import { BUILD_SLOTS, BUILD_THREADS, waitQuiet } from "../../../harness/src/lib/host/quiet";
import { type Stats, stats } from "../../../harness/src/lib/metrics";
import { orderedMap } from "../../../harness/src/lib/pool";
import { type Compiler, compiler, compilers, harness, stdFlags } from "../compiler";
import { leastPasses, readPasses } from "../passes";
import { dirs, root } from "../paths";
import { build, compilerSpec, errorText, level, MINI, passed, PROGRAMS, runner, type Target } from "../program";
import { CheckError, describe, type JobContext, type Ran } from "../worker";
import { mdTable, measured, modeArg, outArg, saveResults } from "./bench-out";
import { define } from "./define";

const r1 = (n: number) => Number(n.toFixed(n < 10 ? 2 : 1));
const POLL = 2000;
const LIB = join(root, "bench", "lib", "bench");
const HOST_TARGET: Target = process.platform === "darwin" ? (process.arch === "arm64" ? "macos-arm64" : "macos-x64") : process.arch === "arm64" ? "linux-arm64" : "linux-x64";

/** The other languages, by the extension of their twins; the flags of the build mode are added. */
export const TWINS = ["rs", "go", "c", "cpp", "py"] as const;
type Twin = (typeof TWINS)[number];
const TOOLS: Record<Twin, { find: () => string | null; args: readonly string[] }> = {
  rs: { find: rustc.find, args: ["--edition=2021"] },
  go: { find: go.find, args: ["build", "-trimpath"] },
  c: { find: cc.find, args: cc.flags },
  cpp: { find: cc.findCpp, args: cc.cppFlags },
  py: { find: python.find, args: [] },
};

/** Slower or faster only when the best and the middle run both say so by more than 5 percent. */
export function judge(base: Stats, now: Stats): string {
  const [a, b] = [now.min / base.min, now.median / base.median];
  const p = `${((a - 1) * 100).toFixed(0)}%`;
  if (a > 1.05 && b > 1.05) return `slower +${p}`;
  if (a < 0.95 && b < 0.95) return `faster ${p}`;
  return "same";
}

const ok = (r: Ran, what: string) => {
  if (!passed(r)) throw new CheckError(`${what}: ${describe(r)}\n${errorText(r)}${r.stack ? `\n${r.stack}` : ""}`);
  return r;
};

interface Side {
  name: string;
  argv: string[];
  /** The size of the binary; a script has none. */
  bytes?: number;
  runs: number;
  rss: number;
  times: Map<string, number[]>;
}

const side = (name: string, argv: string[], runs: number, bin?: string): Side => ({ name, argv, bytes: bin ? statSync(bin).size : undefined, runs, rss: 0, times: new Map() });

/** The twin of the mini program in `lang`, kept until its source or its compiler changes. */
async function twin(ctx: JobContext, lang: Twin, runs: number, mode: Mode): Promise<Side> {
  const tool = TOOLS[lang].find()!;
  const file = join(PROGRAMS, `mini.${lang}`);
  if (lang === "py") return side(lang, [tool, file], 1);
  const flags = [...TOOLS[lang].args, ...MODE_FLAGS[mode][lang]];
  const key = new Bun.CryptoHasher("sha256").update(readFileSync(file)).update(readFileSync(join(LIB, "bench.h"))).update(`${tool} ${statSync(realpathSync(tool)).mtimeMs} ${flags.join(" ")}`).digest("hex").slice(0, 16);
  const bin = join(dirs.build, "twins", `mini-${lang}-${key}`);
  if (!existsSync(bin)) {
    const tmp = join(ctx.dir, `twin-${lang}`);
    ok(await ctx.exec([tool, ...flags, "-o", tmp, file], { idleMs: 0, env: { GOMAXPROCS: "2" } }), `${lang} twin`);
    mkdirSync(dirname(bin), { recursive: true });
    renameSync(tmp, bin);
  }
  return side(lang, [bin], runs, bin);
}

/** Runs the sides in turns, one process at a time; the first round of a compiled program warms up. `cpu`: the CPU time of a case, not its wall time. */
async function takeTurns(ctx: JobContext, sides: Side[], cpu = false): Promise<{ wrong: string[]; busy: number }> {
  const busy = await waitQuiet(10_000);
  ctx.step("measure");
  const sums = new Map<string, Set<string>>();
  for (let i = -1; i < Math.max(...sides.map((s) => s.runs)); i++) for (const s of sides) {
    if (i >= s.runs || (i < 0 && s.runs === 1)) continue;
    const r = ok(await ctx.exec(s.argv, { quiet: true, pollMs: POLL, timeoutMs: 120_000 }), s.name);
    s.rss = Math.max(s.rss, r.maxRss);
    for (const m of r.stdout.matchAll(/^case (\S+) (\d+) (\S+)(?:.* user_ns=(\d+) sys_ns=(\d+))?/gm)) {
      sums.set(m[1]!, (sums.get(m[1]!) ?? new Set()).add(m[3]!));
      const ns = cpu && m[4] ? Number(m[4]) + Number(m[5]) : Number(m[2]);
      if (i >= 0) s.times.set(m[1]!, [...(s.times.get(m[1]!) ?? []), ns / 1e6]);
    }
  }
  return { wrong: [...sums].filter(([, s]) => s.size > 1).map(([n]) => n), busy };
}

const CMP = join(root, "bench", "cmp");

/** The programs of bench/cmp whose name holds one of `patterns`; the mini program without patterns. */
export function programsOf(patterns: readonly string[]): { name: string; file: string }[] {
  if (patterns.length === 0) return [{ name: "mini", file: MINI }];
  const all = readdirSync(CMP).sort();
  const unknown = patterns.find((p) => !all.some((n) => n.includes(p)));
  if (unknown !== undefined) throw new CheckError(`no program ${unknown} in bench/cmp: ${all.join(", ")}`);
  return all.filter((n) => patterns.some((p) => n.includes(p))).map((name) => ({ name, file: join(CMP, name, `${name}.xl`) }));
}

/** The programs of one compiler as one side, a case named PROGRAM/CASE. */
function joined(name: string, parts: { program: string; side: Side }[]): Side {
  const all = side(name, [], parts[0]!.side.runs);
  all.bytes = parts.reduce((s, p) => s + p.side.bytes!, 0);
  all.rss = Math.max(...parts.map((p) => p.side.rss));
  for (const p of parts) for (const [k, v] of p.side.times) all.times.set(p.program === "mini" ? k : `${p.program}/${k}`, v);
  return all;
}

/** Whether a compiler after the first is faster or slower in any case. */
const anyMoved = (sides: Side[]) =>
  [...sides[0]!.times].some(([name, base]) => sides.slice(1).some((s) => judge(stats(base), stats(s.times.get(name) ?? base)) !== "same"));

/** The mini program, or `file`, built by a compiler. */
async function miniOf(ctx: JobContext, c: Compiler, n: number, o: { target: Target; mode: Mode; runs: number }, name = "mini", file = MINI): Promise<Side> {
  const bin = join(ctx.dir, `${name}-${n}`);
  const threads = (await ctx.exec([c.path, "--help"], { quiet: true })).stdout.includes("--jobs") ? ["-j", String(BUILD_THREADS)] : [];
  ok(await build(ctx, c, file, { target: o.target, flags: [...MODE_FLAGS[o.mode].xl, ...threads], out: bin }), `${c.spec} builds ${name}.xl`);
  const run = runner(o.target, bin, []);
  if ("skip" in run) throw new CheckError(run.skip);
  return side(c.spec, run.argv, o.runs, bin);
}

const COMPILERS_BUILT = "the compilers are release builds (-O3)";

const warn = (busy: number) => (busy > 0.25 ? `other programs used ${(busy * 100).toFixed(0)}% of the CPU: do not trust small differences` : "");

export const benchQuick = define({
  name: "bench_quick",
  summary:
    "Did a change make generated code faster? Sixteen short cases of the mini program, the compilers taking turns, one process at a time; best and median time, peak memory, binary size. " +
    "The first compiler is the base. Takes a few seconds. programs: [vec, sort10] times every case of those programs of bench/cmp instead, in CPU time: use it after each change of a pass. " +
    "A program with a case that moved is measured a second time before the verdict. For xl against other languages use bench_langs, for a record bench_full.",
  schema: {
    programs: z.array(z.string()).default([]).describe("programs of bench/cmp whose name holds one of them, such as vec; none: the mini program"),
    compilers: z.array(compilerSpec).min(1).max(4).default(["ref:HEAD", "current"]),
    target: z.enum(["macos-arm64", "macos-x64"]).default("macos-arm64"),
    mode: modeArg,
    runs: z.number().int().min(3).max(30).default(7),
    out: outArg,
  },
  positional: "programs",
  async run(ctx, a) {
    const programs = programsOf(a.programs);
    const cs = await compilers(ctx, a.compilers);
    return ctx.lock("heavy", async () => {
      ctx.step("build");
      const groups: { program: string; sides: Side[] }[] = [];
      for (const p of programs) {
        const of: Side[] = [];
        for (const [i, c] of cs.entries()) of.push(await miniOf(ctx, c, i, a, p.name, p.file));
        groups.push({ program: p.name, sides: of });
      }
      const wrong: string[] = [];
      let busy = 0;
      const measure = async (g: (typeof groups)[number]) => {
        const r = await takeTurns(ctx, g.sides, a.programs.length > 0);
        wrong.push(...r.wrong.map((n) => (g.program === "mini" ? n : `${g.program}/${n}`)).filter((n) => !wrong.includes(n)));
        busy = Math.max(busy, r.busy);
      };
      for (const g of groups) await measure(g);
      // A change of load looks like a change of the code: only what stays in twice the runs counts.
      for (const g of groups) if (anyMoved(g.sides)) await measure(g);
      const sides = cs.map((c, i) => joined(c.spec, groups.map((g) => ({ program: g.program, side: g.sides[i]! }))));
      const cases = [...sides[0]!.times.keys()].map((name) => {
        const of = sides.map((s) => stats(s.times.get(name) ?? []));
        return {
          case: name,
          ms: Object.fromEntries(sides.map((s, i) => [s.name, `${r1(of[i]!.min)} (${r1(of[i]!.median)})`])),
          ...(cs.length > 1 ? { change: Object.fromEntries(cs.slice(1).map((c, i) => [c.spec, judge(of[0]!, of[i + 1]!)])) } : {}),
        };
      });
      const moved = (how: string) => cases.filter((c) => Object.values(c.change ?? {}).some((v) => v.startsWith(how))).map((c) => c.case).join(", ") || "none";
      const parts = [
        wrong.length ? `CHECKSUMS DIFFER: ${wrong.join(", ")}` : "",
        cs.length > 1 ? `against ${cs[0]!.spec}: faster ${moved("faster")}; slower ${moved("slower")}` : `${cases.length} cases`,
        warn(busy),
      ];
      const summary = parts.filter(Boolean).join("; ");
      const data = { measured: measured(cs), unit: `${a.programs.length ? "CPU" : "wall"} ms: best (median)`, cases, binaryKb: Object.fromEntries(sides.map((s) => [s.name, r1(s.bytes! / 1000)])), peakMb: Object.fromEntries(sides.map((s) => [s.name, r1(s.rss / 1048576)])) };
      const names = sides.map((s) => s.name);
      const table = mdTable(
        [`case, ${data.unit}`, ...names, ...names.slice(1).map((n) => `${n} against ${names[0]}`)],
        [
          ...cases.map((c) => [c.case, ...names.map((n) => c.ms[n]!), ...names.slice(1).map((n) => c.change?.[n] ?? "-")]),
          ["binary KB", ...names.map((n) => String(data.binaryKb[n])), ...names.slice(1).map(() => "")],
          ["peak MB", ...names.map((n) => String(data.peakMb[n])), ...names.slice(1).map(() => "")],
        ],
      );
      const samples = Object.fromEntries(sides.map((s) => [s.name, Object.fromEntries(s.times)]));
      return { ok: wrong.length === 0, summary, data: { ...data, file: saveResults(ctx, a.out, `bench_quick, ${a.mode}: ${names.join(", ")}`, cs, `${a.mode} builds: xlc ${MODE_FLAGS[a.mode].xl.join(" ")}, for ${a.target}; ${COMPILERS_BUILT}`, summary, table, { ...data, samples }) } };
    });
  },
});

/** One case: its best time in ms by language. */
interface CaseTimes {
  category: string;
  name: string;
  ms: Partial<Record<Lang, number>>;
}

const geomean = (v: number[]) => Math.exp(v.reduce((s, x) => s + Math.log(x), 0) / v.length);
const LANG_NAMES: Record<Lang, string> = { xl: "xl", rs: "Rust", go: "Go", c: "C", cpp: "C++", py: "Python" };

/** The table of the categories: how many times the time of each language xl takes. */
function langTable(cases: CaseTimes[], langs: Lang[], sizes: Partial<Record<Lang, string>>): { text: string; overall: string } {
  const twins = langs.filter((l) => l !== "xl");
  const ratio = (v: CaseTimes[], l: Lang) => {
    const r = v.flatMap((c) => (c.ms.xl && c.ms[l] ? [c.ms.xl / c.ms[l]!] : []));
    return r.length ? `${geomean(r).toFixed(2)}x` : "-";
  };
  const row = (c: string[]) => `| ${c.join(" | ")} |`;
  const head = (c: string[]) => [row(c), row(c.map((_, i) => (i === 0 ? "---" : "---:")))];
  const groups = [...new Set(cases.map((c) => c.category))]
    .map((g) => ({ g, v: cases.filter((c) => c.category === g) }))
    .map((x) => ({ ...x, worst: geomean(x.v.flatMap((c) => twins.filter((l) => l !== "py" && c.ms[l]).map((l) => c.ms.xl! / c.ms[l]!))) }))
    .sort((a, b) => b.worst - a.worst);
  const overall = twins.map((l) => `${ratio(cases, l)} ${LANG_NAMES[l]}`).join(", ");
  const text = [
    "xl time / the other's time: under 1 xl is faster, over 1 xl is slower.",
    "",
    ...head(["category", ...twins.map((l) => LANG_NAMES[l])]),
    ...groups.map(({ g, v }) => row([g, ...twins.map((l) => ratio(v, l))])),
    row(["**all**", ...twins.map((l) => `**${ratio(cases, l)}**`)]),
    "",
    ...head(["case (best ms)", ...langs.map((l) => LANG_NAMES[l])]),
    ...cases.map((c) => row([c.name, ...langs.map((l) => (c.ms[l] === undefined ? "-" : String(r1(c.ms[l]!))))])),
    ...(Object.keys(sizes).length ? [row(["binary KB", ...langs.map((l) => sizes[l] ?? "-")])] : []),
  ].join("\n");
  return { text, overall };
}

export const benchLangs = define({
  name: "bench_langs",
  summary:
    "Where xl stands against Rust, Go, C, C++ and Python, by category (sort, hashmap, strings, numeric, ...), with the time of every case. One program runs at a time. " +
    "The default takes about ten seconds: the mini program and its twins. full: true measures all of bench/cmp and takes minutes: use it with patterns such as hashmap, or wait_s 0. Nothing is recorded.",
  schema: {
    compiler: compilerSpec.default("current"),
    langs: z.array(z.enum(TWINS)).min(1).default([...TWINS]),
    mode: modeArg,
    full: z.boolean().default(false),
    patterns: z.array(z.string()).default([]).describe("only the categories whose name holds one of them"),
    runs: z.number().int().min(1).max(30).optional().describe("runs of each compiled program: default 5, with full 3; Python runs once"),
    out: outArg,
  },
  positional: "patterns",
  async run(ctx, a) {
    const c = await compiler(ctx, a.compiler);
    const missing = a.langs.filter((l) => !TOOLS[l].find());
    const langs: Lang[] = ["xl", ...a.langs.filter((l) => !missing.includes(l))];
    const keep = (category: string) => a.patterns.length === 0 || a.patterns.some((p) => category.includes(p));
    return ctx.lock("heavy", async () => {
      let cases: CaseTimes[];
      let wrong: string[];
      let busy = 0;
      const sizes: Partial<Record<Lang, string>> = {};
      if (a.full) {
        ctx.step("bench compare");
        const json = join(ctx.dir, "compare.json");
        // The names in bench/cmp are GROUP/NAME, and only the name is a category.
        const r = await harness(ctx, ["bench", "compare", ...a.patterns, "--xlc", c.path, "--langs", langs.join(","), "--mode", a.mode, "-n", String(a.runs ?? 3), "-w", "1", "--build-runs", "1", "--json", json], { timeoutMs: 2 * 3_600_000, idleMs: 180_000, pollMs: POLL });
        if (!existsSync(json)) throw new CheckError(`bench compare: ${describe(r)}\n${`${r.stdout}${r.stderr}`.trim().slice(-2500)}`);
        type Program = { name: string; cases: string[]; differ: string[]; langs: Partial<Record<Lang, { cases: Record<string, { ms: Stats }> }>> };
        const programs = JSON.parse(readFileSync(json, "utf8")) as Program[];
        cases = programs.flatMap((p) => p.cases.map((n) => ({
          category: p.name.split("/")[1]!,
          name: `${p.name.split("/")[1]}/${n}`,
          ms: Object.fromEntries(langs.flatMap((l) => (p.langs[l] ? [[l, p.langs[l]!.cases[n]!.ms.min]] : []))),
        })));
        wrong = programs.flatMap((p) => p.differ.map((n) => `${p.name}/${n}`));
      } else {
        ctx.step("build");
        const runs = a.runs ?? 5;
        // xlc has many threads and builds alone; the others have about one each and build side by side.
        const xl = await miniOf(ctx, c, 0, { target: HOST_TARGET, mode: a.mode, runs });
        const sides = [xl, ...(await orderedMap(langs.filter((l): l is Twin => l !== "xl"), BUILD_SLOTS, (l) => twin(ctx, l, runs, a.mode)))];
        ({ wrong, busy } = await takeTurns(ctx, sides));
        for (const [i, l] of langs.entries()) if (sides[i]!.bytes) sizes[l] = r1(sides[i]!.bytes! / 1000).toFixed(0);
        cases = [...xl.times.keys()].map((n) => ({ category: n.split("/")[0]!, name: n, ms: Object.fromEntries(langs.map((l, i) => [l, Math.min(...(sides[i]!.times.get(n) ?? []))])) })).filter((x) => keep(x.category));
      }
      if (cases.length === 0) throw new CheckError(`no category matches ${a.patterns.join(", ")}`);
      const { text, overall } = langTable(cases, langs, sizes);
      const parts = [wrong.length ? `CHECKSUMS DIFFER: ${wrong.join(", ")}` : "", `xl takes ${overall} (geometric mean of ${cases.length} cases)`, missing.length ? `no tool for ${missing.join(", ")}` : "", warn(busy)];
      const summary = parts.filter(Boolean).join("; ");
      return { ok: wrong.length === 0, summary, data: { measured: measured([c]), file: saveResults(ctx, a.out, `bench_langs, ${a.mode}: ${c.spec}`, [c], `${modeText(a.mode)}; ${COMPILERS_BUILT}`, summary, text, { compiler: c.what, langs, cases }), table: text } };
    });
  },
});

export const benchCompiler = define({
  name: "bench_compiler",
  summary:
    "How fast compilers compile: hello, the mini program and the compiler's own source; wall time, CPU time, peak memory. " +
    "current and ref:X are built by themselves first (`@2`), so the code they generate counts too. " +
    "passes: true adds the time of every phase and optimizer pass, and how many functions each pass changed: what a new pass costs.",
  schema: {
    passes: z.boolean().default(false).describe("the time of each phase and pass; most useful with inputs [self], levels [-O3]"),
    compilers: z.array(compilerSpec).min(1).max(4).default(["ref:HEAD", "current"]),
    levels: z.array(level).min(1).default(["-O0", "-O3"]),
    runs: z.number().int().min(2).max(20).default(4),
    inputs: z.array(z.enum(["hello", "mini", "self"])).min(1).default(["hello", "mini", "self"]).describe("what they compile; self, the compiler's own source, takes longest"),
    jobs: z.number().int().min(1).max(64).optional().describe("their threads (`-j`); 1 gives the steadiest times"),
    out: outArg,
  },
  async run(ctx, a) {
    const cs = await compilers(ctx, a.compilers.map((s) => (/^(current|ref:[^@]+)$/.test(s) ? `${s}@2` : s)));
    return ctx.lock("heavy", async () => {
      const busy = await waitQuiet(10_000);
      const std = await stdFlags(ctx);
      const files = { hello: join(PROGRAMS, "hello.xl"), mini: MINI, self: join(ctx.dir, "src", "main.xl") };
      const inputs = [...new Set(a.inputs)].map((n) => [n, files[n]] as const);
      // A copy: the tree may change while we measure.
      if (a.inputs.includes("self")) cpSync(join(root, "src"), join(ctx.dir, "src"), { recursive: true });
      const threads = a.jobs ? ["-j", String(a.jobs)] : [];
      ctx.step("measure");
      const rows = [];
      const lines: string[][] = [];
      const passes: Record<string, Record<string, string>> = {};
      for (const [name, file] of inputs) for (const l of a.levels) {
        const samples = cs.map(() => [] as Ran[]);
        for (let i = -1; i < a.runs; i++) for (const [k, c] of cs.entries()) {
          const r = ok(await ctx.exec([c.path, file, ...std, l, ...threads, ...(a.passes ? ["--time-passes"] : []), "-o", join(ctx.dir, "out")], { quiet: true, pollMs: POLL, cwd: ctx.dir }), `${c.spec} builds ${name}`);
          if (i >= 0) samples[k]!.push(r);
        }
        if (a.passes) {
          const by = samples.map((s) => leastPasses(s.map((r) => readPasses(r.stderr))));
          const names = new Set(by.flatMap((m) => [...m.keys()]));
          passes[`${name} ${l}`] = Object.fromEntries([...names].map((n) => [n, by.map((m) => {
            const p = m.get(n);
            return p ? `${r1(p.ms)}${p.changed === undefined ? "" : ` (${p.changed})`}` : "-";
          }).join(" | ")]));
        }
        const wall = samples.map((s) => stats(s.map((r) => r.ms)));
        const cpu = samples.map((s) => stats(s.map((r) => r.cpuMs)));
        lines.push([`${name} ${l}`, ...cs.flatMap((_, k) => [r1(wall[k]!.min), r1(cpu[k]!.min)].map(String)), ...cs.slice(1).map((_, k) => judge(wall[0]!, wall[k + 1]!))]);
        rows.push({
          build: `${name} ${l}`,
          ...Object.fromEntries(cs.map((c, k) => [c.spec, { wallMs: r1(wall[k]!.min), cpuMs: r1(cpu[k]!.min), peakMb: Math.round(Math.max(...samples[k]!.map((r) => r.maxRss)) / 1048576), ...(k ? { wall: judge(wall[0]!, wall[k]!), cpu: judge(cpu[0]!, cpu[k]!) } : {}) }])),
        });
      }
      const summary = `${rows.length} builds, best of ${a.runs}${warn(busy) && `; ${warn(busy)}`}`;
      const data = { measured: measured(cs), compilerKb: Object.fromEntries(cs.map((c) => [c.spec, Math.round(statSync(c.path).size / 1024)])), rows, ...(a.passes ? { passesUnit: `ms over all threads (functions changed): ${cs.map((c) => c.spec).join(" | ")}`, passes } : {}) };
      const passTables = Object.entries(passes).map(([b, of]) => `\n\n${mdTable([`${b}: pass, ms (functions changed)`, ...cs.map((c) => c.spec)], Object.entries(of).map(([n, v]) => [n, ...v.split(" | ")]))}`);
      const table = passTables.reduce((s, t) => s + t, mdTable(["build", ...cs.flatMap((c) => [`${c.spec} ms`, `${c.spec} CPU ms`]), ...cs.slice(1).map((c) => `${c.spec} against ${cs[0]!.spec}`)], lines));
      return { ok: true, summary, data: { ...data, file: saveResults(ctx, a.out, "bench_compiler", cs, `Builds at ${a.levels.join(" and ")}; ${COMPILERS_BUILT}`, summary, table, data) } };
    });
  },
});
