// The differential check of two builds of xlc from the same tree, A and B: stage 1 (built by the
// released xlc) and stage 3 (built by this tree's own code generator). The two run the same
// source, so for every input they must exit the same, print the same and write the same bytes. A
// miscompile that only one code generator makes shows here, also one that the fixpoint of stages
// 2 and 3 cannot see because it reproduces itself.
//
// The inputs, each run by A and by B in a directory of its own with the same relative output name:
//   std    A and B each write the std unit (docs/units.md); the units must agree section by
//          section (unit-file.ts says which sections name the compiler and are left out)
//   unit   every test/unit/*.test.xl, `--emit obj` for the host, each compiler reading its own
//          std unit: the object of the program itself must be the same bytes
//   e2e    every test/e2e/*.xl, no stdlib, `--emit obj` for every target in TARGETS
//   diag   every test/unit/diag program, `--check` (the diagnostics must be the same text)
// The compilers are started directly, with no shell, and the bytes are compared in the harness.
import { mkdir, rm } from "node:fs/promises";
import { basename, join, relative } from "pathe";
import type { Xlc } from "../../lib/cmd";
import { exists, glob, readText, remove, sameBytes, tempDir } from "../../lib/fs";
import { repo } from "../../lib/paths";
import { orderedMap } from "../../lib/pool";
import { captureSeparate, type SeparateResult } from "../../lib/process";
import type { Check, CheckContext, StepResult } from "../../lib/progress";
import type { Toolchain } from "../../toolchain";
import { runCase } from "./case";
import type { Shard } from "./options";
import { unitDifferences } from "./unit-file";

/** Every target xlc has a backend for, with and without an OS. */
export const TARGETS = [
  "aarch64-apple-darwin",
  "x86_64-apple-darwin",
  "aarch64-unknown-linux-gnu",
  "x86_64-unknown-linux-gnu",
  "i686-unknown-linux-gnu",
  "armv7-unknown-linux-gnueabihf",
  "x86_64-pc-windows-msvc",
  "aarch64-pc-windows-msvc",
  "i686-pc-windows-msvc",
  "aarch64-unknown",
  "armv7-unknown",
  "x86_64-unknown",
  "i686-unknown",
] as const;

type Kind = "unit" | "e2e" | "diag";

export interface Input {
  kind: Kind;
  file: string;
  /** `e2e/NAME`, `unit/NAME`, `diag/DIR/NAME`. */
  name: string;
  /** What the input costs against the others, for the order and the shards. */
  weight: number;
}

/**
 * What one input costs A and B together, in milliseconds of CPU time measured on macOS arm64:
 * a diag input is one front end run, an e2e input 13 small objects, a unit input one program
 * against the std unit. A unit input that imports a part of the compiler (`../../src/...`)
 * compiles that part too, and one that imports its driver (`../../src/cli`) nearly all of it.
 */
const WEIGHT = { diag: 25, e2e: 120, unit: 500, unitOfCompiler: 2_000, unitOfDriver: 20_000 } as const;

/** The weight of a unit input, from what it imports. */
function unitWeight(text: string): number {
  if (/from "\.\.\/\.\.\/src\/cli"/.test(text)) return WEIGHT.unitOfDriver;
  if (/from "\.\.\/\.\.\/src\//.test(text)) return WEIGHT.unitOfCompiler;
  return WEIGHT.unit;
}

/** Every input, in no particular order. */
export async function diffInputs(): Promise<Input[]> {
  const unitDir = repo.path("test", "unit");
  const diagDir = repo.path("test", "unit", "diag");
  const [units, e2es, diag1, diag2] = await Promise.all([
    glob(unitDir, "*.test.xl"),
    glob(repo.path("test", "e2e"), "*.xl"),
    glob(diagDir, "*.xl"),
    glob(diagDir, "*/*.xl"),
  ]);
  const unitWeights = await Promise.all(units.map(async (f) => unitWeight(await readText(f))));
  return [
    ...units.map((f, i) => ({ kind: "unit" as const, file: f, name: `unit/${basename(f, ".test.xl")}`, weight: unitWeights[i]! })),
    ...e2es.map((f) => ({ kind: "e2e" as const, file: f, name: `e2e/${basename(f, ".xl")}`, weight: WEIGHT.e2e })),
    ...[...diag1, ...diag2].map((f) => ({
      kind: "diag" as const,
      file: f,
      name: `diag/${relative(diagDir, f).replace(/\.xl$/, "")}`,
      weight: WEIGHT.diag,
    })),
  ];
}

/**
 * The inputs of one shard, the costliest first. The inputs are sorted by weight, then name, and
 * each goes to the shard with the least weight so far (the lowest number on a tie): the split
 * is the same on every host and spreads the slow inputs evenly.
 */
export function shardInputs(inputs: readonly Input[], shard?: Shard): Input[] {
  const sorted = [...inputs].sort((x, y) => y.weight - x.weight || (x.name < y.name ? -1 : x.name > y.name ? 1 : 0));
  if (!shard) return sorted;
  const load = new Array<number>(shard.count).fill(0);
  const mine: Input[] = [];
  for (const input of sorted) {
    let k = 0;
    for (let i = 1; i < load.length; i++) if (load[i]! < load[k]!) k = i;
    load[k]! += input.weight;
    if (k === shard.index - 1) mine.push(input);
  }
  return mine;
}

interface Side {
  run: SeparateResult;
  /** The object it wrote, if any. */
  object?: string;
}

/** The first lines where two outputs differ, A's with `<` and B's with `>`. */
function firstDifference(a: string, b: string, n = 10): string {
  const la = a.split("\n");
  const lb = b.split("\n");
  let i = 0;
  while (i < la.length && i < lb.length && la[i] === lb[i]) i++;
  const show = (lines: string[], mark: string) => lines.slice(i, i + n).map((l) => `${mark} ${l}`);
  return [`  from line ${i + 1}:`, ...show(la, "<"), "  ---", ...show(lb, ">")].join("\n");
}

/** Why A and B disagree on one run, with the detail; undefined when they agree. */
async function disagreement(a: Side, b: Side): Promise<{ why: string; detail?: string } | undefined> {
  if (a.run.code !== b.run.code) {
    return { why: `exit ${a.run.code} vs ${b.run.code}`, detail: firstDifference(a.run.stderr + a.run.stdout, b.run.stderr + b.run.stdout) };
  }
  if (a.run.stdout !== b.run.stdout || a.run.stderr !== b.run.stderr) {
    return { why: "the messages differ", detail: firstDifference(a.run.stderr + a.run.stdout, b.run.stderr + b.run.stdout) };
  }
  if (!!a.object !== !!b.object) return { why: "only one wrote an object" };
  if (a.object && b.object && !(await sameBytes(a.object, b.object))) return { why: "the objects differ" };
  return undefined;
}

export interface DiffConfig {
  a: Xlc;
  b: Xlc;
  /** The flags that give a program the stdlib. */
  std: readonly string[];
  toolchain: Toolchain;
  shard?: Shard;
}

/** The check: A and B on every input of the shard. */
export function diffCheck(cfg: DiffConfig): Check {
  const of = cfg.shard ? ` (shard ${cfg.shard.index}/${cfg.shard.count})` : "";
  return {
    id: "selfhost/diff",
    title: `stage 1 and stage 3 differ${of}`,
    parallel: true,
    run: (ctx) => runDiff(cfg, ctx, of),
  };
}

async function runDiff(cfg: DiffConfig, ctx: CheckContext, of: string): Promise<Omit<StepResult, "id">> {
  const all = await diffInputs();
  const inputs = shardInputs(all, cfg.shard);
  let failed = 0;
  // The std unit of each compiler, which the unit inputs read.
  let units: { a: string; b: string } | undefined;
  if (inputs.some((i) => i.kind === "unit")) {
    const ok = await runCase("selfhost/diff/std", ctx, async () => {
      const config = { defines: [], extra: [] };
      const [a, b] = await Promise.all([cfg.toolchain.stdUnit(cfg.a, config), cfg.toolchain.stdUnit(cfg.b, config)]);
      units = { a, b };
      const problems = await unitDifferences(a, b);
      if (problems.length === 0) return { ok: true, note: "A and B write the same std unit" };
      return { ok: false, note: "the std units differ", detail: problems.slice(0, 20).join("\n") };
    });
    if (!ok) failed++;
  }

  const work = await tempDir("diff");
  let done = 0;
  const total = inputs.length;
  ctx.progress(`0/${total}`);
  try {
    // A and B of an input run at the same time: two processes per input, rounded up.
    await orderedMap(inputs, Math.ceil(ctx.jobs / 2), async (input, index) => {
      const ok = await runCase(`selfhost/diff/${input.name}`, ctx, () => runInput(cfg, input, join(work, String(index)), units));
      done++;
      if (!ok) failed++;
      ctx.progress(`${done}/${total}${failed > 0 ? `, ${failed} failed` : ""}`);
    });
  } finally {
    await remove(work);
  }
  const counted = `${total} inputs${of}`;
  return failed === 0
    ? { ok: true, note: `A and B agree on ${counted}` }
    : { ok: false, note: `A and B disagree on ${failed} of ${counted}` };
}

/** One input: A and B on each of its runs; the input's directory is removed after. */
async function runInput(
  cfg: DiffConfig,
  input: Input,
  dir: string,
  units: { a: string; b: string } | undefined,
): Promise<Omit<StepResult, "id">> {
  // One run: the arguments for a compiler, given its std unit.
  type Run = { target: string; args: (unit: string) => string[] };
  let runs: Run[];
  switch (input.kind) {
    case "e2e":
      runs = TARGETS.map((t) => ({ target: t, args: () => [input.file, "--emit", "obj", "--target", t, "-o", "out.o"] }));
      break;
    case "diag":
      runs = [{ target: "", args: () => [input.file, "--check"] }];
      break;
    case "unit":
      if (!units) return { ok: false, note: "no std unit" };
      runs = [{ target: "", args: (unit) => [input.file, "--unit", `std=${unit}`, ...cfg.std, "--emit", "obj", "-o", "out.o"] }];
      break;
  }
  const dirs = { a: join(dir, "a"), b: join(dir, "b") };
  await Promise.all([mkdir(dirs.a, { recursive: true }), mkdir(dirs.b, { recursive: true })]);
  const side = async (which: "a" | "b", run: Run): Promise<Side> => {
    const d = dirs[which];
    const object = join(d, "out.o");
    await rm(object, { force: true });
    const xlc = which === "a" ? cfg.a : cfg.b;
    const unit = units ? units[which] : "";
    const label = `diff ${which.toUpperCase()} ${input.name}${run.target ? ` ${run.target}` : ""}`;
    const r = await captureSeparate([xlc.path, ...run.args(unit)], { cwd: d, label });
    return { run: r, object: (await exists(object)) ? object : undefined };
  };
  const problems: string[] = [];
  const whys: string[] = [];
  try {
    for (const run of runs) {
      const [a, b] = await Promise.all([side("a", run), side("b", run)]);
      const d = await disagreement(a, b);
      if (!d) continue;
      const where = run.target ? `${run.target}: ` : "";
      whys.push(`${where}${d.why}`);
      problems.push(`${input.name}${run.target ? `/${run.target}` : ""}: ${d.why}${d.detail ? `\n${d.detail}` : ""}`);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  const note = input.kind === "e2e" ? `${runs.length} targets` : input.kind === "diag" ? "--check" : "against the std unit";
  if (problems.length === 0) return { ok: true, note };
  return { ok: false, note: whys.slice(0, 3).join("; ") + (whys.length > 3 ? `; ${whys.length - 3} more` : ""), detail: problems.join("\n") };
}
