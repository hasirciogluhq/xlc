// bench_full: a release candidate, or the tree, over all of bench/cmp with `harness bench
// compare`, against an older release. Releases are kept as docs/bench.md says: bench/history/rcN,
// and vs-rcM.md in the folder of the newer one. The tree is never recorded.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { cpus, release as osRelease, totalmem } from "node:os";
import { join, relative } from "pathe";
import { z } from "zod";
import { sha256File } from "../../../harness/src/lib/fs";
import { type Lang, findTools, LANGS } from "../../../harness/src/commands/bench/compare/measure";
import { toolVersions } from "../../../harness/src/commands/bench/compare/record";
import type { Stats } from "../../../harness/src/lib/metrics";
import { pin } from "../../../harness/src/toolchain/pin";
import { releasedVersion } from "../../../harness/src/toolchain/release";
import { type Compiler, compiler, harness, releaseVersion } from "../compiler";
import { logDir, root, writeWhole } from "../paths";
import { passed } from "../program";
import { CheckError, describe, type JobContext } from "../worker";
import { type Mode, modeText } from "../../../harness/src/lib/cmd";
import { modeArg, outDir } from "./bench-out";
import { define } from "./define";

/** The settings of the records (rc13 on); a record compares only with the same settings. */
const SETTINGS = { runs: 5, warmup: 1, buildRuns: 3, pyRuns: 1 };

interface LangJson {
  build: { wallMs: Stats; cpuMs: Stats; maxRss: Stats };
  binary: number;
  cases: Record<string, { sum: string; ms: Stats }>;
}
type ProgramJson = { name: string; cases: string[]; langs: Partial<Record<Lang, LangJson>> };
interface Meta {
  xlc: { version: string; sha256: string };
  std: { tag: string };
  rustc: { version: string };
  go: { version: string };
  /** Missing in the records made before these languages joined. */
  c?: { version: string };
  cpp?: { version: string };
  python?: { version: string };
  host: { os: string; arch: string; cpu: string; memoryBytes: number };
  settings: typeof SETTINGS;
}

interface Side {
  version: string;
  /** The folder name in bench/history. */
  name: string;
  results: ProgramJson[];
  /** The release, or the branch, the commit and the local changes. */
  source: string;
  /** Where the numbers are. */
  from: string;
  /** Measured in turns with the other side, beside the same twins. */
  together?: boolean;
}

const RC = /^(\d+\.\d+\.\d+)-rc\.(\d+)$/;
const HISTORY = join(root, "bench", "history");

/** A record's folder as a reader sees it: from the repository when it is inside. */
function shown(history: string, name: string): string {
  const at = relative(root, join(history, name));
  return at.startsWith("..") ? join(history, name) : at;
}

interface Subject {
  /** The release, or `current`. */
  version: string;
  name: string;
}

function release(spec: string): Subject {
  const version = releaseVersion(spec);
  if (!version) throw new CheckError(`${spec} is no release: give one such as rc.18`);
  const m = RC.exec(version);
  return { version, name: !m ? version : m[1] === "1.0.0" ? `rc${m[2]}` : `${m[1]}-rc${m[2]}` };
}

const hasRecord = (history: string, s: Subject) => existsSync(join(history, s.name, "meta.json"));
const readMeta = (history: string, name: string): Meta => JSON.parse(readFileSync(join(history, name, "meta.json"), "utf8"));

/** The newest recorded release before `version`. */
function recordBefore(history: string, version: string): Subject | undefined {
  if (!existsSync(history)) return undefined;
  return readdirSync(history)
    .filter((d) => existsSync(join(history, d, "meta.json")))
    .map((d) => ({ name: d, version: readMeta(history, d).xlc.version }))
    // Only a record a release gave its name to: a run between releases has the version of the last one.
    .filter((r) => releaseVersion(r.version) && release(r.version).name === r.name && Bun.semver.order(r.version, version) < 0)
    .sort((a, b) => Bun.semver.order(b.version, a.version))[0];
}

/** Why a record cannot stand beside a run made now; undefined when it can. */
async function unlike(ctx: JobContext, m: Meta, sha256: string): Promise<string | undefined> {
  const line = async (argv: string[]) => (Bun.which(argv[0]!) ? (await ctx.exec(argv, { quiet: true })).stdout.split("\n")[0]!.trim() : "");
  const mac = process.platform === "darwin";
  const tools = await toolVersions(findTools(LANGS).tools);
  const now: Record<string, [unknown, unknown]> = {
    compiler: [m.xlc.sha256, sha256],
    settings: [JSON.stringify(m.settings), JSON.stringify(SETTINGS)],
    stdlib: [m.std.tag, pin.std.tag],
    rustc: [m.rustc.version, tools.rustc.version],
    go: [m.go.version, tools.go.version],
    "C compiler": [m.c?.version, tools.c.version],
    "C++ compiler": [m.cpp?.version, tools.cpp.version],
    Python: [m.python?.version, tools.python.version],
    OS: [m.host.os, mac ? `macOS ${await line(["sw_vers", "-productVersion"])}` : `${process.platform} ${osRelease()}`],
    CPU: [m.host.cpu, mac ? await line(["sysctl", "-n", "machdep.cpu.brand_string"]) : (cpus()[0]?.model.trim() ?? "")],
    memory: [m.host.memoryBytes, totalmem()],
  };
  const other = Object.entries(now).filter(([, [a, b]]) => a !== b).map(([k]) => k);
  return other.length ? other.join(", ") : undefined;
}

const change = (a: number, b: number) => `${b >= a ? "+" : ""}${((b / a - 1) * 100).toFixed(1)}%`;
const ms = (n: number) => (n < 10 ? n.toFixed(2) : n.toFixed(1));
const ratio = (a?: number, b?: number) => (a && b ? `${(a / b).toFixed(2)}x` : "-");
const geomean = (v: number[]) => Math.exp(v.reduce((s, x) => s + Math.log(x), 0) / v.length);

export function comparison(old: Side, now: Side, notes: string[], mode: Mode = "release"): { text: string; summary: string; checksums: string[] } {
  const row = (c: (string | number)[]) => `| ${c.join(" | ")} |`;
  const head = (c: string[]) => [row(c), row(c.map((_, i) => (i === 0 ? "---" : "---:")))];
  const drift = !(old.together && now.together);
  const speed: { name: string; a: number; b: number; cells: string[] }[] = [];
  const builds: string[] = [];
  const checksums: string[] = [];
  const wall: number[] = [];
  for (const q of now.results) {
    const p = old.results.find((r) => r.name === q.name);
    if (!p?.langs.xl || !q.langs.xl) continue;
    const [x, y] = [p.langs.xl, q.langs.xl];
    wall.push(y.build.wallMs.median / x.build.wallMs.median);
    builds.push(row([q.name, ms(x.build.wallMs.median), ms(y.build.wallMs.median), change(x.build.wallMs.median, y.build.wallMs.median), ms(x.build.cpuMs.median), ms(y.build.cpuMs.median), (x.build.maxRss.max / 1048576).toFixed(0), (y.build.maxRss.max / 1048576).toFixed(0), (x.binary / 1024).toFixed(0), (y.binary / 1024).toFixed(0), change(x.binary, y.binary)]));
    for (const c of q.cases) {
      const [a, b] = [x.cases[c], y.cases[c]];
      if (!a || !b) continue;
      if (a.sum !== b.sum) checksums.push(`${q.name}/${c}`);
      const [ra, rb] = [p.langs.rs?.cases[c]?.ms.median, q.langs.rs?.cases[c]?.ms.median];
      speed.push({ name: `${q.name}/${c}`, a: a.ms.median, b: b.ms.median, cells: [ms(a.ms.median), ms(b.ms.median), change(a.ms.median, b.ms.median), ratio(a.ms.median, ra), ratio(b.ms.median, rb), ...(drift ? [ra && rb ? change(ra, rb) : "-"] : [])] });
    }
  }
  if (speed.length === 0) throw new CheckError("the two runs have no case in common");
  const by = [...speed].sort((p, q) => p.b / p.a - q.b / q.a);
  const code = geomean(speed.map((s) => s.b / s.a));
  const build = geomean(wall);
  const slower = by.filter((s) => s.b / s.a > 1.05).reverse();
  const faster = by.filter((s) => s.b / s.a < 0.95);
  const list = (v: typeof by) => (v.length ? v.slice(0, 15).map((s) => `- ${s.name}: ${change(s.a, s.b)}`) : ["- none"]);
  const summary = `${now.name} against ${old.name}: run time ${change(1, code)}, build time ${change(1, build)} (geometric means); ${faster.length} cases faster, ${slower.length} slower by more than 5%`;
  const text = [
    `# ${now.name} against ${old.name}`,
    "",
    `${summary}.`,
    "",
    `- ${old.name}: ${old.source}, ${old.from}`,
    `- ${now.name}: ${now.source}, ${now.from}`,
    `- ${modeText(mode)}; the compilers are release builds. ${SETTINGS_TEXT}`,
    ...notes.map((n) => `- ${n}`),
    ...(drift
      ? ["- Measured at different times. The Rust twins do not change between the runs: a large `rs drift`", "  means the machine did, and the change of that case says little."]
      : ["- Measured together: the two compilers took turns run by run."]),
    "",
    "## Faster by more than 5%", "", ...list(faster), "",
    "## Slower by more than 5%", "", ...list(slower), "",
    "## Case time (ms, median)", "",
    ...head(["case", old.name, now.name, "change", `${old.name} / rs`, `${now.name} / rs`, ...(drift ? ["rs drift"] : [])]),
    ...speed.map((s) => row([s.name, ...s.cells])), "",
    "## Build (median) and binary", "",
    ...head(["program", `${old.name} ms`, `${now.name} ms`, "change", `${old.name} cpu ms`, `${now.name} cpu ms`, `${old.name} peak MiB`, `${now.name} peak MiB`, `${old.name} KiB`, `${now.name} KiB`, "size"]),
    ...builds, "",
  ].join("\n");
  return { text, summary, checksums };
}

/** The run time of one side against its twins. */
export function alone(s: Side): string {
  const against = (l: Lang, lang: string) => {
    const v = s.results.flatMap((p) => p.cases.flatMap((c) => {
      const [x, y] = [p.langs.xl?.cases[c]?.ms.median, p.langs[l]?.cases[c]?.ms.median];
      return x && y ? [x / y] : [];
    }));
    return v.length ? `${geomean(v).toFixed(2)}x ${lang}` : "";
  };
  return `${s.name}: run time ${[against("rs", "Rust"), against("go", "Go"), against("c", "C"), against("cpp", "C++"), against("py", "Python")].filter(Boolean).join(", ") || "measured"} (geometric mean of the cases)`;
}

const SETTINGS_TEXT = "Each case alone in its process, median; the settings are in meta.json (docs/bench.md)";

export const benchFull = define({
  name: "bench_full",
  summary:
    "The full benchmark: all of bench/cmp against Rust, Go, C, C++ and Python, one program at a time. bench_full rc.18 records that release in bench/history/rc18 by the rules of docs/bench.md and compares it with the release recorded before it, when there is one. " +
    "With old (rc.17) it compares the two and measures what has no record. compiler: current compares the tree with the last release and writes only to the job's log folder. " +
    "It takes many minutes: call it with wait_s 0 and follow it with job_status. Run it only when the user asks.",
  schema: {
    compiler: z.string().describe("a release such as rc.18, or current"),
    old: z.string().optional().describe("the older release to compare with, such as rc.17; default: the release recorded before, for current the last release"),
    patterns: z.array(z.string()).default([]).describe("a trial of some programs: nothing is written under bench/"),
    mode: modeArg.describe("release, o2 or debug builds of every language; only release is recorded, the others go to the log folder"),
    runs: z.number().int().min(1).max(20).optional().describe("only for a trial"),
    out: z.string().optional().describe("another folder for the results; a relative path starts at the repository. Default: bench/history for releases, where records are also looked up, and .mcp/logs/JOB for a trial and for current"),
  },
  positional: "compiler",
  async run(ctx, a) {
    const tree = a.compiler === "current";
    if (a.old === "current") throw new CheckError("old is a release; the tree is the new side: compiler current");
    const trial = a.patterns.length > 0;
    // Only a full release run of a release goes to the records.
    const recording = !trial && !tree && a.mode === "release";
    const history = recording && a.out ? outDir(ctx, a.out) : HISTORY;
    const files = recording ? logDir(ctx.job.id) : outDir(ctx, a.out);
    let now: Subject = tree ? { version: "current", name: "current" } : release(a.compiler);
    let old: Subject | undefined = a.old ? release(a.old) : tree ? release(await releasedVersion()) : recordBefore(history, now.version);
    // Without `old`, an older record that no longer fits is no reason to measure that release again.
    const chosen = a.old !== undefined || tree;
    if (old?.version === now.version) throw new CheckError("compiler and old are the same release");
    if (old && !tree && Bun.semver.order(old.version, now.version) > 0) [old, now] = [now, old];
    if (a.runs && !trial) throw new CheckError("runs is for a trial with patterns; a full run keeps the settings of docs/bench.md");
    const { runs, warmup, buildRuns, pyRuns } = trial ? { runs: a.runs ?? 3, warmup: 1, buildRuns: 1, pyRuns: 1 } : SETTINGS;
    // Every compiler is there before the long part starts. The tree is built by itself, as a release is.
    const used = new Map<string, Compiler>();
    for (const s of [old, now]) if (s) used.set(s.version, await compiler(ctx, s.version === "current" ? "current@2" : s.version));
    const source = (s: Subject) => used.get(s.version)!.source;
    return ctx.lock("heavy", async () => {
      const notes: string[] = [];
      /** The kept record of a side, when it can stand beside a run made now. */
      const kept = async (s: Subject): Promise<{ side?: Side; why?: string }> => {
        if (trial || a.mode !== "release" || !hasRecord(history, s)) return {};
        const why = await unlike(ctx, readMeta(history, s.name), await sha256File(used.get(s.version)!.path));
        return why ? { why } : { side: { ...s, source: source(s), results: read(join(history, s.name, "results.json")), from: `the record ${shown(history, s.name)}` } };
      };
      const sides = new Map<Subject, Side>();
      const measure: Subject[] = [];
      for (const s of [old, now]) {
        if (!s) continue;
        const { side, why } = await kept(s);
        if (side) sides.set(s, side);
        else if (why && s === old && !chosen) notes.push(`not compared with ${shown(history, s.name)}: it was made with another ${why}. Give old to measure that release again`);
        else {
          if (why) notes.push(`${shown(history, s.name)} was made with another ${why}; ${s.name} was measured again and the record left as it is`);
          measure.push(s);
        }
      }
      if (measure.length) {
        // Both at once when both are needed: they take turns beside one set of twins.
        const [main, base] = measure.length === 2 ? [measure[1]!, measure[0]!] : [measure[0]!, undefined];
        ctx.step(`bench compare: ${measure.map((s) => s.name).join(" and ")}`);
        const out = (s: Subject, ext: string) => join(files, `${s.name}.${ext}`);
        const keeps = (s: Subject) => recording && !hasRecord(history, s);
        const r = await harness(
          ctx,
          [
            "bench", "compare", ...a.patterns, "--xlc", used.get(main.version)!.path, "--json", out(main, "json"), "--markdown", out(main, "md"),
            ...(keeps(main) ? ["--record", main.name] : []),
            ...(base ? ["--base", used.get(base.version)!.path, "--base-json", out(base, "json"), "--base-markdown", out(base, "md"), ...(keeps(base) ? ["--base-record", base.name] : [])] : []),
            "-n", String(runs), "-w", String(warmup), "--build-runs", String(buildRuns), "--py-runs", String(pyRuns), "--history", history, "--mode", a.mode,
            "--note", "The released binary, which the release job built from its tag; the tree field names the checkout that ran the bench. Recorded by bench_full (docs/quick.md).",
          ],
          { timeoutMs: 4 * 3_600_000, idleMs: 180_000, pollMs: 2000 },
        );
        if (!passed(r)) throw new CheckError(`bench compare: ${describe(r)}\n${`${r.stdout}${r.stderr}`.trim().slice(-1500)}${r.stack ? `\n${r.stack}` : ""}\nthe numbers, when it got that far, are in ${files}`);
        for (const s of measure) sides.set(s, { ...s, source: source(s), results: read(out(s, "json")), from: keeps(s) ? `recorded now in ${shown(history, s.name)}` : "measured now", together: base !== undefined });
      }
      const before = old && sides.get(old);
      const after = sides.get(now)!;
      if (!before) {
        if (!old) notes.push("no older release is recorded: nothing to compare with");
        return { ok: true, summary: `${alone(after)}; ${after.from}`, data: { measured: [`${now.name}: ${after.source}`], notes, tables: after.from.startsWith("measured") ? join(files, `${now.name}.md`) : join(history, now.name, "results.md") } };
      }
      const { text, summary, checksums } = comparison(before, after, notes, a.mode);
      const file = join(recording ? join(history, now.name) : files, `vs-${before.name}.md`);
      writeWhole(file, text);
      return {
        ok: checksums.length === 0,
        summary: `${checksums.length ? `CHECKSUMS DIFFER: ${checksums.join(", ")}; ` : ""}${summary}; ${alone(after)}`,
        data: { measured: [before, after].map((s) => `${s.name}: ${s.source}`), comparison: file, notes, text: text.split("## Case time")[0]!.trim() },
      };
    });
  },
});

const read = (file: string) => JSON.parse(readFileSync(file, "utf8")) as ProgramJson[];
