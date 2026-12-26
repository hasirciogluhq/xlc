// Builds a program tree, runs it and compares what it prints with the interpreter's answer.
import { join } from "pathe";
import type { Xlc } from "../../lib/cmd";
import { HarnessError } from "../../lib/errors";
import { remove } from "../../lib/fs";
import { host } from "../../lib/host";
import { capture } from "../../lib/process";
import type { Toolchain } from "../../toolchain";
import { interpret, Invalid } from "./interp";
import type { Program } from "./ir";
import { printProgram } from "./print";

/** Valid programs the compiler refuses, reported and not fixed yet. Remove a line with its fix. */
const KNOWN_REFUSALS = [
  // A call that takes a value of the type of the place is thought to write the place.
  /after the place it views may have been changed/,
];

const BUILD_MS = 20_000;
const RUN_MS = 10_000;

/** One way to build and run a program. */
export interface Way {
  name: string;
  flags: string[];
  /** The command in front of the program, such as an emulator. */
  runner: string[];
  /** Reads std from its unit; a unit holds for one level only. */
  unit: boolean;
}

/** The ways of `--ways`: `O0` (std from its unit), `O1`, `O2`, `O3`, `inc` (`--incremental`), `arm64` (QEMU). */
export function wayOf(name: string): Way {
  const plain = { name, runner: [], unit: false };
  if (name === "O0") return { ...plain, flags: ["-O0"], unit: true };
  if (/^O[1-3]$/.test(name)) return { ...plain, flags: [`-${name}`] };
  if (name === "inc") return { ...plain, flags: ["-O0", "--incremental"] };
  if (name === "arm64") {
    const qemu = Bun.which("qemu-aarch64-static") ?? Bun.which("qemu-aarch64");
    if (!qemu) throw new HarnessError("fuzz: the way arm64 needs qemu-aarch64 on PATH");
    return { ...plain, flags: ["-O2", "--target", "aarch64-unknown-linux-gnu"], runner: [qemu] };
  }
  throw new HarnessError(`fuzz: no way ${name} (O0, O1, O2, O3, inc, arm64)`);
}

export interface Verdict {
  /** `ok`, `skip` (no valid test), or the kind of failure; two failures of one kind may have one cause. */
  kind: string;
  /** The way that failed. */
  way?: Way;
  detail: string;
}

/**
 * The lines, with each run of drops in one order. Which of two values that end at the same moment
 * goes first is no reason to call an answer wrong; a drop that comes too early or too late is.
 */
function settle(lines: string[]): string[] {
  const out: string[] = [];
  let drops: string[] = [];
  for (const l of [...lines, ""]) {
    if (/^[dx]\d+$/.test(l)) drops.push(l);
    else {
      out.push(...drops.sort(), l);
      drops = [];
    }
  }
  return out;
}

/** The first lines that differ, for a reader. */
function difference(want: string[], got: string[]): string {
  let i = 0;
  while (i < want.length && want[i] === got[i]) i++;
  const from = Math.max(0, i - 3);
  const show = (l: string[]) => l.slice(from, i + 6).join(" ");
  return `line ${i + 1}: want ${show(want)}\n${" ".repeat(`line ${i + 1}:`.length)} got  ${show(got)}\n`;
}

export class Judge {
  #flags: string[] = [];
  #unit: string[] = [];
  #count = 0;

  constructor(
    private readonly xlc: Xlc,
    private readonly toolchain: Toolchain,
    readonly ways: readonly Way[],
    private readonly dir: string,
    /** Compare the order of drops that follow each other too. */
    private readonly strict = false,
  ) {}

  async prepare(): Promise<void> {
    const extra = await this.xlc.supported(["--verify-mir"]);
    this.#flags = [...(await this.toolchain.stdFlags()), ...extra, "--context", "0"];
    if (this.ways.some((w) => w.unit)) this.#unit = ["--unit", `std=${await this.toolchain.stdUnit(this.xlc, { defines: [], extra })}`];
  }

  async judge(p: Program, ways = this.ways): Promise<Verdict> {
    let want: string[];
    try {
      want = interpret(p, { noPendingPanics: true });
    } catch (e) {
      if (e instanceof Invalid) return { kind: "skip", detail: e.message };
      throw e;
    }
    const base = join(this.dir, `p${this.#count++}`);
    const file = `${base}.xl`;
    await Bun.write(file, printProgram(p));
    try {
      for (const way of ways) {
        const v = await this.one(file, `${base}${host.exe}`, want, way);
        if (v.kind === "skip") return v;
        if (v.kind !== "ok") return { ...v, way };
      }
    } finally {
      await Promise.all([file, `${base}${host.exe}`, `${base}.cache`].map(remove));
    }
    return { kind: "ok", detail: "" };
  }

  private async one(file: string, out: string, want: string[], way: Way): Promise<Verdict> {
    const flags = [...this.#flags, ...(way.unit ? this.#unit : []), ...way.flags];
    if (way.flags.includes("--incremental")) flags.push("--cache-dir", `${out}.cache`, "--shared-cache-dir", join(this.dir, "shared"));
    const b = await this.xlc.compile(file, { flags, out }, { timeoutMs: BUILD_MS });
    if (b.timedOut) return { kind: "compiler hangs", detail: "" };
    if (b.code !== 0) {
      if (KNOWN_REFUSALS.some((k) => k.test(b.output))) return { kind: "skip", detail: "a known refusal" };
      const first = /^error(\[E\d+\])?:? ?(.*)/m.exec(b.output);
      // The names in a message differ from program to program.
      const what = first ? `${first[1] ?? ""} ${first[2]!.replace(/`[^`]*`/g, "_")}` : `exit ${b.code}`;
      return { kind: `refused ${what.trim()}`, detail: b.output };
    }
    const r = await capture([...way.runner, out], { timeoutMs: RUN_MS });
    const got = r.stdout.split("\n").slice(0, -1);
    const bad = got.find((l) => l.startsWith("BAD"));
    if (bad) return { kind: bad.replace(/ \S+$/, ""), detail: difference(want, got) };
    const [a, c] = this.strict ? [want, got] : [settle(want), settle(got)];
    if (a.join("\n") !== c.join("\n")) {
      if (r.timedOut) return { kind: "program hangs", detail: difference(want, got) };
      if (r.code !== 0) return { kind: `exit ${r.code}`, detail: difference(want, got) };
      const drops = (l: string[]) => l.filter((x) => /^[dx=]/.test(x)).sort().join();
      return { kind: drops(want) === drops(got) ? "wrong output" : "wrong drops", detail: difference(want, got) };
    }
    if (r.code !== 0) return { kind: `exit ${r.code}`, detail: r.output.slice(-400) };
    return { kind: "ok", detail: "" };
  }
}
