#!/usr/bin/env bun
// harness: the build and test driver of the xlc repository, for CI and agents (docs/harness.md).
// Run it as `bun tools/harness/main.ts <command>`.
//
// It fetches the released xlc and the stdlib that tools/harness/toolchain.json pins into
// build/harness/, builds the compiler, and drives the tests: the unit tests itself, the e2e,
// native and self-host tests through their shell scripts. No other tool is needed.
import { createHash } from "node:crypto";
import {
  closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync,
  renameSync, rmSync, statSync, writeFileSync,
} from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
import pin from "./toolchain.json";

const root = resolve(import.meta.dir, "../..");
const cache = join(root, "build", "harness");
const windows = process.platform === "win32";
const exe = windows ? ".exe" : "";

/** A path as given on the command line, made absolute; on Windows a Git Bash `/c/x` is `C:/x`. */
function hostPath(p: string): string {
  if (windows) {
    const m = p.match(/^\/([a-zA-Z])(\/.*)?$/);
    if (m) p = `${m[1]!.toUpperCase()}:${m[2] ?? "/"}`;
  }
  return resolve(p);
}

function die(msg: string): never {
  console.error(`harness: ${msg}`);
  process.exit(2);
}

function hostOs(): string {
  switch (process.platform) {
    case "darwin": return "darwin";
    case "linux": return "linux";
    case "win32": return "windows";
  }
  return die(`no xlc release for the OS ${process.platform}`);
}

function hostArch(): string {
  switch (process.arch) {
    case "arm64": return "arm64";
    case "x64": return "amd64";
  }
  return die(`no xlc release for the CPU ${process.arch}`);
}

/** Runs a command to the end; its output goes to this process. Returns the exit status. */
function run(cmd: string[], opts: { cwd?: string; env?: Record<string, string> } = {}): number {
  const p = Bun.spawnSync(cmd, {
    cwd: opts.cwd ?? root,
    env: { ...process.env, ...opts.env },
    stdio: ["inherit", "inherit", "inherit"],
  });
  return p.exitCode ?? 1;
}

/** Runs a command with stdout and stderr in one file, in the order it wrote them. */
async function capture(cmd: string[], log: string, cwd = root, timeoutMs = 600_000): Promise<{ code: number; out: string }> {
  const fd = openSync(log, "w");
  try {
    const p = Bun.spawn(cmd, { cwd, stdio: ["ignore", fd, fd], timeout: timeoutMs });
    await p.exited;
    const code = p.signalCode ? 128 : (p.exitCode ?? 1);
    return { code, out: readFileSync(log, "utf8") };
  } finally {
    closeSync(fd);
  }
}

function sha256(data: Uint8Array | string): string {
  return createHash("sha256").update(data).digest("hex");
}

// --- the toolchain ------------------------------------------------------------------------------

/** The released xlc of toolchain.json, downloaded once. HARNESS_XLC replaces it. */
async function releasedXlc(): Promise<string> {
  if (process.env.HARNESS_XLC) return hostPath(process.env.HARNESS_XLC);
  const v = pin.xlc.version;
  const dir = join(cache, "xlc", v);
  const bin = join(dir, `xlc${exe}`);
  if (existsSync(bin)) return bin;
  const os = hostOs(), arch = hostArch();
  const archive = `xlc_${v}_${os}_${arch}.${os === "windows" ? "zip" : "tar.gz"}`;
  const base = `${pin.xlc.releases}/v${v}`;
  console.error(`harness: fetching ${archive}`);
  const sums = await download(`${base}/checksums.txt`);
  const data = await download(`${base}/${archive}`);
  const line = new TextDecoder().decode(sums).split("\n").find((l) => l.trim().endsWith(` ${archive}`));
  if (!line) die(`checksums.txt of v${v} has no line for ${archive}`);
  if (line.trim().split(/\s+/)[0] !== sha256(data)) die(`${archive}: the checksum does not match`);
  const tmp = mkdtempSync(join(tmpdir(), "harness-xlc-"));
  try {
    const file = join(tmp, archive);
    writeFileSync(file, data);
    // Windows 10 and later ship bsdtar, which also reads zip archives.
    const tar = windows ? join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe") : "tar";
    if (run([tar, "-xf", file, "-C", tmp]) !== 0) die(`cannot unpack ${archive}`);
    mkdirSync(dir, { recursive: true });
    renameSync(join(tmp, `xlc${exe}`), bin);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  return bin;
}

async function download(url: string): Promise<Uint8Array> {
  let last = "";
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) return new Uint8Array(await r.arrayBuffer());
      last = `HTTP ${r.status}`;
      if (r.status === 404) break;
    } catch (e) {
      last = String(e);
    }
    await Bun.sleep(1000 * (i + 1));
  }
  return die(`cannot fetch ${url}: ${last}`);
}

/** The stdlib import root (the `src` of xl-std at the pinned commit). HARNESS_STD replaces it. */
function stdRoot(): string {
  if (process.env.HARNESS_STD) return hostPath(process.env.HARNESS_STD);
  const dir = join(cache, "std", pin.std.tag);
  const stamp = join(dir, ".commit");
  if (existsSync(stamp) && readFileSync(stamp, "utf8").trim() === pin.std.commit) return join(dir, "src");
  // HARNESS_STD_REPOSITORY: another clone source, such as a local checkout of xl-std.
  const repo = process.env.HARNESS_STD_REPOSITORY ?? pin.std.repository;
  console.error(`harness: fetching xl-std ${pin.std.tag}`);
  const tmp = `${dir}.tmp`;
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(dirname(dir), { recursive: true });
  let ok = false;
  for (let i = 0; i < 4 && !ok; i++) {
    ok = run(["git", "-c", "advice.detachedHead=false", "clone", "-q", "--depth", "1", "--branch", pin.std.tag, repo, tmp]) === 0;
    if (!ok) rmSync(tmp, { recursive: true, force: true });
  }
  if (!ok) die(`cannot clone ${repo} at ${pin.std.tag}`);
  const head = Bun.spawnSync(["git", "-C", tmp, "rev-parse", "HEAD"]).stdout.toString().trim();
  if (head !== pin.std.commit) die(`xl-std ${pin.std.tag} is commit ${head}, toolchain.json pins ${pin.std.commit}`);
  rmSync(join(tmp, ".git"), { recursive: true, force: true });
  writeFileSync(join(tmp, ".commit"), `${head}\n`);
  rmSync(dir, { recursive: true, force: true });
  renameSync(tmp, dir);
  return join(dir, "src");
}

/** The flags that give a program the stdlib. */
function stdFlags(std: string): string[] {
  return ["-M", `std=${std}`, "--import", "std", "-DfeatureDefaultAllocator=true"];
}

/**
 * The stdlib as a unit of `xlc` (docs/units.md), written once per compiler binary and stdlib and
 * kept in build/harness/units. A program built with it reads std's AST and objects instead of
 * compiling std again.
 */
async function stdUnit(xlc: string, std: string, defines: string[]): Promise<string> {
  // The unit holds the configuration it was built with: the importer must pass the same defines.
  const key = sha256(readFileSync(xlc)).slice(0, 16) + "-" + sha256([std, pin.std.commit, ...defines].join("\n")).slice(0, 8);
  const dir = join(cache, "units");
  const file = join(dir, `std-${key}.xlu`);
  if (existsSync(file)) return file;
  mkdirSync(dir, { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  const log = join(dir, `std-${key}.log`);
  const r = await capture([xlc, "--emit=unit", "std", "--module-root", `std=${std}`, "-DfeatureDefaultAllocator=true", ...defines, "-o", tmp], log);
  if (r.code !== 0) {
    process.stdout.write(r.out);
    die(`${xlc} cannot write the std unit`);
  }
  rmSync(log, { force: true });
  renameSync(tmp, file);
  return file;
}

/** The compiler a test command checks: its argument, else XLC, else build/xlc. */
function compilerUnderTest(arg: string | undefined): string {
  const xlc = hostPath(arg ?? process.env.XLC ?? join(root, "build", `xlc${exe}`));
  if (!existsSync(xlc)) die(`no compiler at ${xlc} (build it with \`harness build\`)`);
  return xlc;
}

// --- parallel work ------------------------------------------------------------------------------

/** Runs `f` on every item, `jobs` at a time, and prints each result in item order. */
async function each<T>(items: T[], jobs: number, f: (x: T, i: number) => Promise<string>): Promise<void> {
  const done: (string | undefined)[] = new Array(items.length);
  let next = 0, shown = 0;
  const flush = () => {
    while (shown < items.length && done[shown] !== undefined) process.stdout.write(done[shown++]!);
  };
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      done[i] = await f(items[i]!, i);
      flush();
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(jobs, items.length)) }, worker));
  flush();
}

// --- unit tests ---------------------------------------------------------------------------------

/**
 * The expectations of a diag program: "L error[E0716] 6" for a line, "L error[E0716] 6:5" for a
 * line and column, "F warning[W0301]" for the file.
 */
function expected(text: string): string[] {
  const out: string[] = [];
  text.split("\n").forEach((line, n) => {
    let kind = "", rest = "";
    let at = line.indexOf("// expect-file:");
    if (at >= 0) { kind = "F"; rest = line.slice(at + 15); }
    else if ((at = line.indexOf("// expect:")) >= 0) { kind = "L"; rest = line.slice(at + 10); }
    if (!kind) return;
    for (const m of rest.matchAll(/(error|warning)\[[EW][0-9]+\](@[0-9]+)?/g)) {
      const [code, col] = m[0].split("@");
      out.push(kind === "L" ? `L ${code} ${n + 1}${col ? `:${col}` : ""}` : `F ${code}`);
    }
  });
  return out;
}

/**
 * The diagnostics of one `xlc --check` run: [code, line, column]. The line and column are 0 when
 * the diagnostic has none or is in another file than `base`.
 */
function reported(base: string, out: string): [string, number, number][] {
  const lines = out.split("\n");
  const got: [string, number, number][] = [];
  for (let i = 0; i < lines.length; i++) {
    if (!/^(error|warning)\[[EW][0-9]+\]/.test(lines[i]!)) continue;
    const code = lines[i]!.slice(0, lines[i]!.indexOf("]") + 1);
    let line = 0, col = 0;
    // The location is on the next line, which is not itself a diagnostic.
    const nx = lines[++i];
    const m = nx?.match(/:([0-9]+):([0-9]+)[ \t\r]*$/);
    if (m && nx!.includes(`${base}:${m[1]}:`)) { line = Number(m[1]); col = Number(m[2]); }
    got.push([code, line, col]);
  }
  return got;
}

/** Compares the two; returns the problems, and the exit status the run must have. */
function compare(want: string[], got: [string, number, number][]): { problems: string[]; status: number } {
  const problems: string[] = [];
  const wantLine = new Set<string>(), wantFile = new Set<string>();
  let err = false;
  for (const w of want) {
    const [k, code, at] = w.split(" ");
    if (k === "L") wantLine.add(`${code} ${at}`); else wantFile.add(code!);
    if (code!.startsWith("error")) err = true;
  }
  if (want.length === 0) problems.push("  no `// expect:` comment in the program");
  const shown = new Set<string>(), seenLine = new Set<string>(), seenFile = new Set<string>();
  for (const [code, line, col] of got) {
    const g = `${code} ${line}`, gc = `${code} ${line}:${col}`;
    if (line !== 0 && shown.has(gc)) problems.push(`  reported twice: ${code} on line ${line}`);
    shown.add(gc);
    if (wantLine.has(gc)) seenLine.add(gc);
    else if (wantLine.has(g)) seenLine.add(g);
    else if (wantFile.has(code)) seenFile.add(code);
    else problems.push(`  not expected: ${code} on line ${line} column ${col}`);
  }
  for (const k of wantLine) {
    if (seenLine.has(k)) continue;
    const [code, at] = k.split(" ");
    problems.push(`  missing: ${code} on line ${at!.replace(":", " column ")}`);
  }
  for (const k of wantFile) if (!seenFile.has(k)) problems.push(`  missing: ${k}`);
  return { problems, status: err ? 1 : 0 };
}

function files(dir: string, keep: (name: string) => boolean, deep: boolean): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const p = join(dir, e.name);
    if (e.isDirectory()) { if (deep) out.push(...files(p, keep, deep)); }
    else if (keep(e.name)) out.push(p);
  }
  return out;
}

/**
 * harness unit [xlc] [-j N] [--source] [patterns...]
 *   1. test/unit/diag: programs the compiler must refuse or warn about (`xlc --check`); each says
 *      what it expects in comments (docs/tools.md).
 *   2. test/unit/**\/*.test.xl: programs on std/testing; each is built with the stdlib and run, and
 *      passes when it exits 0. They read the stdlib from its unit unless --source is given.
 */
async function unitCmd(args: string[]): Promise<number> {
  let jobs = availableParallelism(), source = false, xlcArg: string | undefined;
  const patterns: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === "-j") jobs = Number(args[++i]) || jobs;
    else if (a.startsWith("-j")) jobs = Number(a.slice(2)) || jobs;
    else if (a === "--source") source = true;
    else if (a.startsWith("-")) die(`unit: unknown flag ${a}`);
    else if (xlcArg === undefined && !a.endsWith(".xl") && existsSync(hostPath(a)) && statSync(hostPath(a)).isFile()) xlcArg = a;
    else patterns.push(a);
  }
  const xlc = compilerUnderTest(xlcArg);
  const std = stdRoot();
  const unitDir = join(root, "test", "unit");
  const pick = (f: string) => patterns.length === 0 || patterns.some((p) => relative(root, f).includes(p));
  const diags = files(join(unitDir, "diag"), (n) => n.endsWith(".xl") && !n.endsWith("_helper.xl"), true).filter(pick);
  const tests = files(unitDir, (n) => n.endsWith(".test.xl"), true).filter(pick);
  const work = mkdtempSync(join(tmpdir(), "harness-unit-"));
  let pass = 0, fail = 0;
  const t0 = performance.now();
  try {
    await each(diags, jobs, async (file, i) => {
      const name = relative(join(unitDir, "diag"), file).replace(/\\/g, "/").replace(/\.xl$/, "");
      const r = await capture([xlc, file, "--check"], join(work, `diag${i}.log`));
      const text = readFileSync(file, "utf8");
      const { problems, status } = compare(expected(text), reported(basename(file), r.out));
      for (const m of text.matchAll(/\/\/ expect-message: (.*)/g)) {
        if (!r.out.includes(m[1]!)) problems.push(`  missing message: ${m[1]}`);
      }
      if (problems.length > 0) {
        fail++;
        return `FAIL [unit/diag/${name}]\n${problems.join("\n")}\n${r.out}`;
      }
      if (r.code !== status) {
        fail++;
        return `FAIL [unit/diag/${name}] exit ${r.code}, want ${status}\n${r.out}`;
      }
      pass++;
      return `ok   [unit/diag/${name}]\n`;
    });
    const defines = ["-DxlTestNoColor"];
    const flags = [...stdFlags(std), ...defines];
    if (!source && tests.length > 0) flags.unshift("--unit", `std=${await stdUnit(xlc, std, defines)}`);
    await each(tests, jobs, async (file, i) => {
      const name = relative(unitDir, file).replace(/\\/g, "/").replace(/\.test\.xl$/, "");
      const bin = join(work, `t${i}${exe}`);
      const t0 = performance.now();
      const b = await capture([xlc, file, ...flags, "-o", bin], join(work, `b${i}.log`));
      const t1 = performance.now();
      if (b.code !== 0) {
        fail++;
        return `FAIL [unit/${name}] build\n${b.out}`;
      }
      const r = await capture([bin], join(work, `r${i}.log`), root, 120_000);
      rmSync(bin, { force: true });
      const took = `(build ${Math.round(t1 - t0)} ms, run ${Math.round(performance.now() - t1)} ms)`;
      if (r.code !== 0) {
        fail++;
        return `FAIL [unit/${name}] exit ${r.code} ${took}\n${r.out}`;
      }
      pass++;
      return `ok   [unit/${name}] ${took}\n`;
    });
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  const ms = Math.round(performance.now() - t0);
  console.log(`unit: ${pass} passed, ${fail} failed (${diags.length} diag, ${tests.length} programs, ${ms} ms, ${jobs} at a time)`);
  return fail === 0 ? 0 : 1;
}

// --- the other commands -------------------------------------------------------------------------

/** The environment every test script gets: the stdlib directory. */
function scriptEnv(): Record<string, string> {
  return { XLANG_STD: stdRoot() };
}

/** Runs a script of the tree with bash; paths go with forward slashes, which Git Bash also reads. */
function bash(script: string, args: string[]): number {
  return run(["bash", join(root, script).replace(/\\/g, "/"), ...args], { env: scriptEnv() });
}

/** harness build [-o FILE] [--xlc XLC] [xlc flags...]: builds src/main.xl, with the released xlc by default. */
async function buildCmd(args: string[]): Promise<number> {
  let out = join(root, "build", `xlc${exe}`), xlc: string | undefined;
  const rest: string[] = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "-o") out = hostPath(args[++i] ?? die("build: -o needs a file"));
    else if (args[i] === "--xlc") xlc = hostPath(args[++i] ?? die("build: --xlc needs a file"));
    else rest.push(args[i]!);
  }
  xlc ??= await releasedXlc();
  mkdirSync(dirname(out), { recursive: true });
  const t0 = performance.now();
  const code = run([xlc, "src/main.xl", ...stdFlags(stdRoot()), ...rest, "-o", out]);
  if (code === 0) console.error(`harness: built ${relative(root, out) || out} in ${Math.round(performance.now() - t0)} ms`);
  return code;
}

/** harness run [--xlc XLC] FILE [xlc flags...] [-- program args...]: builds FILE with the stdlib and runs it. */
async function runCmd(args: string[]): Promise<number> {
  let xlc: string | undefined, file: string | undefined;
  const flags: string[] = [];
  let i = 0;
  for (; i < args.length && args[i] !== "--"; i++) {
    if (args[i] === "--xlc") xlc = hostPath(args[++i] ?? die("run: --xlc needs a file"));
    else if (file === undefined && args[i]!.endsWith(".xl")) file = hostPath(args[i]!);
    else flags.push(args[i]!);
  }
  if (!file) die("run: give a .xl file");
  xlc ??= process.env.XLC ? hostPath(process.env.XLC) : await releasedXlc();
  const work = mkdtempSync(join(tmpdir(), "harness-run-"));
  try {
    const bin = join(work, `prog${exe}`);
    const code = run([xlc, file, ...stdFlags(stdRoot()), ...flags, "-o", bin], { cwd: process.cwd() });
    if (code !== 0) return code;
    return run([bin, ...args.slice(i + 1)], { cwd: process.cwd() });
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

const usage = `usage: bun tools/harness/main.ts <command> [arguments]

  setup                        fetch the released xlc and the stdlib of tools/harness/toolchain.json
  env                          print the released xlc and the stdlib directory
  flags                        print the stdlib flags of xlc, one per line
  build [-o FILE] [--xlc XLC]  build src/main.xl (default: build/xlc with the released xlc)
  run [--xlc XLC] FILE [-- ..] build FILE with the stdlib and run it
  unit [XLC] [-j N] [--source] [patterns...]
                               the unit tests (test/unit) of XLC (default: $XLC, else build/xlc)
  e2e [XLC]                    the e2e tests (test/e2e/run.sh)
  native                       the encoder tests against the system assembler (test/native/run.sh)
  test [XLC]                   unit, then e2e
  selfhost [arguments...]      the self-host check (test/selfhost/run.sh; its arguments)
  cross [arguments...]         the cross-target chain on a Mac (test/selfhost/cross.sh)
`;

async function main(argv: string[]): Promise<number> {
  const [cmd, ...args] = argv;
  switch (cmd) {
    case "setup": {
      const xlc = await releasedXlc();
      console.log(`xlc  ${xlc}\nstd  ${stdRoot()}`);
      return 0;
    }
    case "env":
      console.log(`xlc  ${await releasedXlc()}\nstd  ${stdRoot()}`);
      return 0;
    case "xlc":
      console.log(await releasedXlc());
      return 0;
    case "std":
      console.log(stdRoot());
      return 0;
    case "flags":
      console.log(stdFlags(stdRoot()).join("\n"));
      return 0;
    case "build": return buildCmd(args);
    case "run": return runCmd(args);
    case "unit": return unitCmd(args);
    case "e2e": return bash("test/e2e/run.sh", [compilerUnderTest(args[0]).replace(/\\/g, "/")]);
    case "native": {
      const env = scriptEnv();
      if (!process.env.XLC) env.XLC = await releasedXlc();
      return run(["bash", join(root, "test/native/run.sh"), ...args], { env });
    }
    case "test": {
      const xlc = compilerUnderTest(args[0]);
      const u = await unitCmd([xlc]);
      const e = bash("test/e2e/run.sh", [xlc.replace(/\\/g, "/")]);
      return u || e;
    }
    case "selfhost": return bash("test/selfhost/run.sh", args);
    case "cross": return bash("test/selfhost/cross.sh", args);
    case undefined: case "-h": case "--help": case "help":
      process.stdout.write(usage);
      return cmd === undefined ? 2 : 0;
  }
  process.stderr.write(usage);
  return die(`unknown command ${cmd}`);
}

process.exit(await main(process.argv.slice(2)));
