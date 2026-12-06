// test/native: the encoders of the native backends against the system assembler, on macOS. Each
// case assembles its `.s` with clang, lists the bytes, halfwords or words of the object, and
// compares them with what its `.xl` program prints (built with the stdlib and run):
//   x86_encode  the x86 encoder, bytes (otool -t; the program's output split at spaces)
//   x86_asm     the `__builtin_asm` assembler the same way (x86_asm.s switches to `.code32`)
//   thumb       the A32 words rewritten to T32 (encode/thumb.xl), halfwords (llvm-objdump -d)
//   encode      the arm64 encoder, words (otool -tj); Apple silicon only
import { basename, join } from "pathe";
import type { Xlc } from "../../lib/cmd";
import { remove, tempDir } from "../../lib/fs";
import { host } from "../../lib/host";
import { Stopwatch, step } from "../../lib/metrics";
import { repo } from "../../lib/paths";
import { capture } from "../../lib/process";
import type { Toolchain } from "../../toolchain";
import { failed, passed } from "../outcome";
import type { Outcome, Suite } from "../types";

interface NativeCase {
  /** The clang flags that pick the target of the `.s`. */
  target: string[];
  /** The command that lists the object, before its path. */
  list: string[];
  /** The reference values from the listing. */
  reference(listing: string): string[];
  /** The values from the program's output. */
  mine(output: string): string[];
  /** Runs on Apple silicon only. */
  arm64Only?: boolean;
}

/** `otool -t`/`-tj`: after the two header lines, every field after the address. */
const otoolFields = (text: string): string[] =>
  lines(text).slice(2).flatMap((l) => l.trim().split(/\s+/).slice(1));

/** `llvm-objdump -d`: the halfwords between the address and the first tab of each code line. */
const objdumpHalfwords = (text: string): string[] =>
  lines(text)
    .filter((l) => /^ +[0-9a-f]+:/.test(l))
    .flatMap((l) => (l.split("\t")[0] ?? "").replace(/^ *[0-9a-f]+: */, "").split(" ").filter(Boolean));

/** The lines of a text, without the empty one after its last newline. */
function lines(text: string): string[] {
  const all = text.split("\n");
  if (all.at(-1) === "") all.pop();
  return all;
}

/** Every space- or line-separated word: `tr ' ' '\n' | grep .`. */
const words = (text: string): string[] => text.split(/[ \n]/).filter((w) => w !== "");

const CASES: Record<string, NativeCase> = {
  x86_encode: { target: ["-arch", "x86_64"], list: ["otool", "-t"], reference: otoolFields, mine: words },
  x86_asm: { target: ["-arch", "x86_64"], list: ["otool", "-t"], reference: otoolFields, mine: words },
  thumb: {
    target: ["-target", "thumbv7-none-linux-gnueabihf"],
    list: ["xcrun", "llvm-objdump", "-d"],
    reference: objdumpHalfwords,
    mine: lines,
  },
  encode: {
    target: ["-target", "arm64-apple-macos"],
    list: ["otool", "-tj"],
    reference: otoolFields,
    mine: lines,
    arm64Only: true,
  },
};

/** The first difference of two lists, with a few values around it. */
function firstDifference(want: string[], got: string[]): string {
  let i = 0;
  while (i < want.length && i < got.length && want[i] === got[i]) i++;
  const from = Math.max(0, i - 3);
  const show = (xs: string[]) => xs.slice(from, i + 4).join(" ") || "(nothing)";
  return [
    `the values differ at ${i} (assembler: ${want.length}, xlc: ${got.length})`,
    `  assembler, from ${from}: ${show(want)}`,
    `  xlc,       from ${from}: ${show(got)}`,
  ].join("\n");
}

export class NativeSuite implements Suite {
  readonly name = "native";
  readonly #dir = repo.path("test", "native");
  #flags: string[] = [];
  #work = "";

  constructor(
    private readonly xlc: Xlc,
    private readonly toolchain: Toolchain,
  ) {}

  /** The `.xl` of each case this machine runs: none off macOS, no arm64 case off Apple silicon. */
  async discover(): Promise<string[]> {
    if (process.platform !== "darwin") return [];
    return Object.entries(CASES)
      .filter(([, c]) => !c.arm64Only || process.arch === "arm64")
      .map(([name]) => join(this.#dir, `${name}.xl`));
  }

  async prepare(): Promise<void> {
    [this.#flags, this.#work] = await Promise.all([this.toolchain.stdFlags(), tempDir("native")]);
  }

  async dispose(): Promise<void> {
    if (this.#work) await remove(this.#work);
  }

  idOf(file: string): string {
    return `native/${basename(file, ".xl")}`;
  }

  async run(file: string, index: number): Promise<Outcome> {
    const name = basename(file, ".xl");
    const c = CASES[name]!;
    const id = this.idOf(file);
    const clock = new Stopwatch();
    const obj = join(this.#work, `${name}.o`);
    const bin = join(this.#work, `${name}${index}${host.exe}`);
    const [asm, build] = await Promise.all([
      step("asm", () => capture(["clang", "-c", ...c.target, join(this.#dir, `${name}.s`), "-o", obj], { label: `clang ${name}.s` })),
      step("build", () => this.xlc.compile(file, { flags: this.#flags, out: bin })),
    ]);
    if (asm.code !== 0) return failed(id, clock.ms, asm.output, "clang");
    if (build.code !== 0) return failed(id, clock.ms, build.output, "build");
    const [listing, run] = await Promise.all([
      step("list", () => capture([...c.list, obj], { label: `${c.list.join(" ")} ${name}.o` })),
      step("run", () => capture([bin], { label: `${id} (run)` })),
    ]);
    if (listing.code !== 0) return failed(id, clock.ms, listing.output, "listing");
    if (run.code !== 0) return failed(id, clock.ms, run.output, `exit ${run.code}`);
    const { want, got, same } = await step("compare", async () => {
      const want = c.reference(listing.stdout);
      const got = c.mine(run.stdout);
      return { want, got, same: want.length === got.length && want.every((v, i) => v === got[i]) };
    });
    const note = `(${want.length} values)`;
    return same ? passed(id, clock.ms, note) : failed(id, clock.ms, firstDifference(want, got), note);
  }
}
