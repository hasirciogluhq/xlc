// Programs under test: where their source comes from, how they are built and where they run.
import { existsSync, writeFileSync } from "node:fs";
import { join, resolve } from "pathe";
import { z } from "zod";
import { type Compiler, stdFlags } from "./compiler";
import { root } from "./paths";
import { CheckError, type ExecOptions, type JobContext, type Ran } from "./worker";

export const TARGETS = {
  "macos-arm64": "aarch64-apple-darwin",
  "macos-x64": "x86_64-apple-darwin",
  "windows-x64": "x86_64-pc-windows-msvc",
  "windows-x86": "i686-pc-windows-msvc",
  "windows-arm64": "aarch64-pc-windows-msvc",
  "linux-x64": "x86_64-unknown-linux-gnu",
  "linux-arm64": "aarch64-unknown-linux-gnu",
  "linux-x86": "i686-unknown-linux-gnu",
  "linux-armv7": "armv7-unknown-linux-gnueabihf",
  "linux-thumbv7": "thumbv7-unknown-linux-gnueabihf",
} as const;
export type Target = keyof typeof TARGETS;
export const ALL_TARGETS = Object.keys(TARGETS) as Target[];
export const LEVELS = ["-O0", "-O1", "-O2", "-O3"] as const;

export const target = z.enum(ALL_TARGETS as [Target, ...Target[]]);
export const level = z.enum(LEVELS);
export const flags = z.array(z.string()).default([]).describe("more flags for the compiler");
export const std = z.boolean().default(true).describe("build with the stdlib");
export const compilerSpec = z.string().describe("current (the tree now), released, rc.N, ref:GITREF or a path; current@2: built by itself");

/** Every check of a program takes its source as text or as a file. */
export const sourceArgs = {
  source: z.string().optional().describe("the program as text; imports of the stdlib work; one statement per line, no `;`; `@noinline fn` keeps a function apart"),
  file: z.string().optional().describe("or a file, relative to the repository"),
};

export const PROGRAMS = join(root, "tools", "quick", "programs");
export const MINI = join(PROGRAMS, "mini.xl");

export function sourceFile(ctx: JobContext, a: { source?: string; file?: string }, fallback?: string): string {
  if (a.source !== undefined && a.file !== undefined) throw new CheckError("give source or file, not both");
  if (a.source !== undefined) {
    const f = join(ctx.dir, "prog.xl");
    writeFileSync(f, a.source);
    return f;
  }
  const f = a.file !== undefined ? resolve(root, a.file) : fallback;
  if (!f) throw new CheckError("give source or file");
  if (!existsSync(f)) throw new CheckError(`no file ${f}`);
  return f;
}

export interface BuildSetup {
  target?: Target;
  level?: string;
  flags?: readonly string[];
  std?: boolean;
  out: string;
}

/** Builds a program; the caller judges the result. */
export async function build(ctx: JobContext, xlc: Compiler, file: string, s: BuildSetup, o: ExecOptions = {}): Promise<Ran> {
  const argv = [xlc.path, file, ...(s.std === false ? [] : await stdFlags(ctx)), ...(s.target ? ["--target", TARGETS[s.target]] : []), ...(s.level ? [s.level] : []), ...(s.flags ?? []), "-o", s.out];
  return ctx.exec(argv, { label: "xlc", cwd: ctx.dir, env: { NO_COLOR: "1" }, ...o });
}

export const passed = (r: Ran) => r.verdict === "exit" && r.code === 0;
export const errorText = (r: Ran, n = 1500) => `${r.stdout}${r.stderr}`.trim().slice(0, n);

/** The command line that runs a binary of `t` here, or why it cannot run. */
export function runner(t: Target, bin: string, args: readonly string[]): { argv: string[]; marker?: string } | { skip: string } {
  if (process.platform !== "darwin" || process.arch !== "arm64") {
    const host = `${process.platform === "win32" ? "windows" : process.platform === "darwin" ? "macos" : "linux"}-${process.arch}`;
    return t === host ? { argv: [bin, ...args] } : { skip: `does not run on ${host}` };
  }
  if (t === "macos-arm64" || t === "macos-x64") return { argv: [bin, ...args] };
  if (t === "windows-x64" || t === "windows-x86") {
    const kr = Bun.which("kr");
    // Wine's processes are not in our process group; the name of the exe finds them.
    return kr ? { argv: [kr, bin, "--", ...args], marker: bin.split("/").pop()! } : { skip: "no kr" };
  }
  return { skip: "built only: runs in CI" };
}

export const exeSuffix = (t: Target) => (t.startsWith("windows") ? ".exe" : "");

/** The times of the case lines (docs/bench.md) differ in every run; the rest must not. */
export const withoutTimes = (stdout: string) => stdout.replaceAll("\r\n", "\n").replace(/^(case \S+) \d+/gm, "$1 -");
