// bench_full: a release candidate, or the tree, over all of bench/cmp with `harness bench
// compare`, against an older release. Releases are kept as docs/bench.md says: bench/history/rcN,
// and vs-rcM.md in the folder of the newer one. The tree is never recorded.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { cpus, loadavg, release as osRelease, totalmem } from "node:os";
import { join } from "pathe";
import { z } from "zod";
import { sha256File } from "../../../harness/src/lib/fs";
import type { Stats } from "../../../harness/src/lib/metrics";
import { pin } from "../../../harness/src/toolchain/pin";
import { releasedVersion } from "../../../harness/src/toolchain/release";
import { compiler, harness, releaseVersion } from "../compiler";
import { logDir, root, writeWhole } from "../paths";
import { passed } from "../program";
import { CheckError, describe, type JobContext } from "../worker";
import { define } from "./define";

/** The settings of the records (rc13 on); a record compares only with the same settings. */
const SETTINGS = { runs: 5, warmup: 1, buildRuns: 3 };

interface LangJson {
  build: { wallMs: Stats; cpuMs: Stats; maxRss: Stats };
  binary: number;
  cases: Record<string, { sum: string; ms: Stats }>;
}
type ProgramJson = { name: string; cases: string[]; langs: Partial<Record<"xl" | "rs" | "go", LangJson>> };
interface Meta {
  xlc: { version: string; sha256: string };
  std: { tag: string };
  rustc: { version: string };
  go: { version: string };
  host: { os: string; arch: string; cpu: string; memoryBytes: number };
  settings: typeof SETTINGS;
}

interface Side {
  version: string;
  /** The folder name in bench/history. */
  name: string;
  results: ProgramJson[];
  /** Where the numbers are. */
  from: string;
}

const RC = /^(\d+\.\d+\.\d+)-rc\.(\d+)$/;
const HISTORY = join(root, "bench", "history");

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

const readMeta = (name: string): Meta => JSON.parse(readFileSync(join(HISTORY, name, "meta.json"), "utf8"));

/** The newest recorded release before `version`. */
function recordBefore(version: string): Subject | undefined {
  return readdirSync(HISTORY)
    .filter((d) => existsSync(join(HISTORY, d, "meta.json")))
    .map((d) => ({ name: d, version: readMeta(d).xlc.version }))
    // Only a record a release gave its name to: a run between releases has the version of the last one.
    .filter((r) => releaseVersion(r.version) && release(r.version).name === r.name && Bun.semver.order(r.version, version) < 0)
    .sort((a, b) => Bun.semver.order(b.version, a.version))[0];
}

/** Why a record cannot stand beside a run made now; undefined when it can. */
async function unlike(ctx: JobContext, m: Meta, sha256: string): Promise<string | undefined> {
  const line = async (argv: string[]) => (Bun.which(argv[0]!) ? (await ctx.exec(argv, { quiet: true })).stdout.split("\n")[0]!.trim() : "");
  const mac = process.platform === "darwin";
  const now: Record<string, [unknown, unknown]> = {
    compiler: [m.xlc.sha256, sha256],
    settings: [JSON.stringify(m.settings), JSON.stringify(SETTINGS)],
    stdlib: [m.std.tag, pin.std.tag],
    rustc: [m.rustc.version, await line(["rustc", "--version"])],
    go: [m.go.version, await line(["go", "version"])],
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

export function comparison(old: Side, now: Side, notes: string[]): { text: string; summary: string; checksums: string[] } {
  const row = (c: (string | number)[]) => `| ${c.join(" | ")} |`;
  const head = (c: string[]) => [row(c), row(c.map((_, i) => (i === 0 ? "---" : "---:")))];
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
      speed.push({ name: `${q.name}/${c}`, a: a.ms.median, b: b.ms.median, cells: [ms(a.ms.median), ms(b.ms.median), change(a.ms.median, b.ms.median), ratio(a.ms.median, ra), ratio(b.ms.median, rb), ra && rb ? change(ra, rb) : "-"] });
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
    `- ${old.name}: xlc ${old.version}, ${old.from}`,
    `- ${now.name}: xlc ${now.version}, ${now.from}`,
    `- ${SETTINGS_TEXT}`,
    ...notes.map((n) => `- ${n}`),
    "- The Rust twins do not change between the runs: a large `rs drift` means the machine did, and",
    "  the change of that case says little.",
    "",
    "## Faster by more than 5%", "", ...list(faster), "",
    "## Slower by more than 5%", "", ...list(slower), "",
    "## Case time (ms, median)", "",
    ...head(["case", old.name, now.name, "change", `${old.name} / rs`, `${now.name} / rs`, "rs drift"]),
    ...speed.map((s) => row([s.name, ...s.cells])), "",
    "## Build (median) and binary", "",
    ...head(["program", `${old.name} ms`, `${now.name} ms`, "change", `${old.name} cpu ms`, `${now.name} cpu ms`, `${old.name} peak MiB`, `${now.name} peak MiB`, `${old.name} KiB`, `${now.name} KiB`, "size"]),
    ...builds, "",
  ].join("\n");
  return { text, summary, checksums };
}

/** The run time of one side against its Rust and Go twins. */
export function alone(s: Side): string {
  const against = (l: "rs" | "go") => {
    const v = s.results.flatMap((p) => p.cases.flatMap((c) => {
      const [x, y] = [p.langs.xl?.cases[c]?.ms.median, p.langs[l]?.cases[c]?.ms.median];
      return x && y ? [x / y] : [];
    }));
    return v.length ? `${geomean(v).toFixed(2)}x ${l === "rs" ? "Rust" : "Go"}` : "";
  };
  return `${s.name}: run time ${[against("rs"), against("go")].filter(Boolean).join(", ") || "measured"} (geometric mean of the cases)`;
}

const SETTINGS_TEXT = "Each case alone in its process, `-O3`, median; the settings are in meta.json (docs/bench.md)";

export const benchFull = define({
  name: "bench_full",
  summary:
    "The full benchmark: all of bench/cmp against Rust and Go. bench_full rc.18 records that release in bench/history/rc18 by the rules of docs/bench.md and compares it with the release recorded before it, when there is one. " +
    "With old (rc.17) it compares the two and measures what has no record. compiler: current compares the tree with the last release and writes only to the job's log folder. " +
    "It takes many minutes: call it with wait_s 0 and follow it with job_status. Run it only when the user asks.",
  schema: {
    compiler: z.string().describe("a release such as rc.18, or current"),
    old: z.string().optional().describe("the older release to compare with, such as rc.17; default: the release recorded before, for current the last release"),
    patterns: z.array(z.string()).default([]).describe("a trial of some programs: nothing is written under bench/"),
    runs: z.number().int().min(1).max(20).optional().describe("only for a trial"),
  },
  positional: "compiler",
  async run(ctx, a) {
    const tree = a.compiler === "current";
    if (a.old === "current") throw new CheckError("old is a release; the tree is the new side: compiler current");
    let now: Subject = tree ? { version: "current", name: "current" } : release(a.compiler);
    let old: Subject | undefined = a.old ? release(a.old) : tree ? release(await releasedVersion()) : recordBefore(now.version);
    // Without `old`, an older record that no longer fits is no reason to measure that release again.
    const chosen = a.old !== undefined || tree;
    if (old?.version === now.version) throw new CheckError("compiler and old are the same release");
    if (old && !tree && Bun.semver.order(old.version, now.version) > 0) [old, now] = [now, old];
    const trial = a.patterns.length > 0;
    if (a.runs && !trial) throw new CheckError("runs is for a trial with patterns; a full run keeps the settings of docs/bench.md");
    const { runs, warmup, buildRuns } = trial ? { runs: a.runs ?? 3, warmup: 1, buildRuns: 1 } : SETTINGS;
    // Nothing goes to bench/history from a trial or from the tree.
    const recording = !trial && !tree;
    // Every compiler is there before the long part starts. The tree is built by itself, as a release is.
    const paths = new Map<string, string>();
    for (const s of [old, now]) if (s) paths.set(s.version, (await compiler(ctx, s.version === "current" ? "current@2" : s.version)).path);
    return ctx.lock("heavy", async () => {
      const notes: string[] = [];
      const one = async (s: Subject, measure: boolean): Promise<Side | undefined> => {
        const xlc = paths.get(s.version)!;
        const has = existsSync(join(HISTORY, s.name, "meta.json"));
        if (!trial && has) {
          const why = await unlike(ctx, readMeta(s.name), await sha256File(xlc));
          if (!why) return { ...s, results: read(join(HISTORY, s.name, "results.json")), from: `the record bench/history/${s.name}` };
          if (!measure) {
            notes.push(`not compared with bench/history/${s.name}: it was made with another ${why}. Give old to measure that release again`);
            return undefined;
          }
          notes.push(`bench/history/${s.name} was made with another ${why}; ${s.name} was measured again and the record left as it is`);
        }
        ctx.step(`${s.name}: bench compare`);
        const load = loadavg()[0]!;
        if (load > cpus().length * 0.75) notes.push(`the machine was busy when ${s.name} started (load ${load.toFixed(1)} on ${cpus().length} CPUs)`);
        const json = join(logDir(ctx.job.id), `${s.name}.json`);
        const keep = recording && !has ? ["--record", s.name, "--note", `The released binary of ${s.version}, which the release job built from its tag; the tree field names the checkout that ran the bench. Recorded by bench_full (docs/quick.md).`] : [];
        const r = await harness(
          ctx,
          ["bench", "compare", ...a.patterns, "--xlc", xlc, "-n", String(runs), "-w", String(warmup), "--build-runs", String(buildRuns), "--json", json, "--markdown", join(logDir(ctx.job.id), `${s.name}.md`), ...keep],
          { timeoutMs: 2 * 3_600_000, idleMs: 180_000, pollMs: 2000 },
        );
        if (!passed(r)) throw new CheckError(`${s.name}: ${describe(r)}\n${`${r.stdout}${r.stderr}`.trim().slice(-2500)}${r.stack ? `\n${r.stack}` : ""}`);
        return { ...s, results: read(json), from: keep.length ? `recorded now in bench/history/${s.name}` : "measured now" };
      };
      const before = old && (await one(old, chosen));
      const after = (await one(now, true))!;
      if (!before) {
        if (!old) notes.push("no older release is recorded: nothing to compare with");
        return { ok: true, summary: `${alone(after)}; ${after.from}`, data: { notes, tables: after.from.startsWith("measured") ? join(logDir(ctx.job.id), `${now.name}.md`) : join(HISTORY, now.name, "results.md") } };
      }
      const { text, summary, checksums } = comparison(before, after, notes);
      const file = recording ? join(HISTORY, now.name, `vs-${before.name}.md`) : join(logDir(ctx.job.id), `vs-${before.name}.md`);
      writeWhole(file, text);
      return {
        ok: checksums.length === 0,
        summary: `${checksums.length ? `CHECKSUMS DIFFER: ${checksums.join(", ")}; ` : ""}${summary}; ${alone(after)}`,
        data: { comparison: file, notes, text: text.split("## Case time")[0]!.trim() },
      };
    });
  },
});

const read = (file: string) => JSON.parse(readFileSync(file, "utf8")) as ProgramJson[];
