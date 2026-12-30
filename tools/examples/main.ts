#!/usr/bin/env bun
// Builds and runs the programs of examples/: `bun tools/examples/main.ts [options] [pattern...]` (docs/examples.md).
//
// What has to be done with an example stands in its first comment lines. This file only reads them, starts programs and
// compares what they print; it knows nothing about the language.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";

const REPO = dirname(dirname(import.meta.dir));
const EXAMPLES = join(REPO, "examples");

type Output = { code: number | null; out: string; err: string };
type Example = {
  file: string;
  name: string;
  text: string;
  targets: string[];
  expect: string;
  known: { target: string; issue: string }[];
  field: (key: string) => string[];
};
type Target = {
  triple: string;
  /** What starts the program; undefined when this machine cannot. */
  run?: string[];
  /** The options of clang for the C side of an example. */
  clang?: string[];
  /** Options of xlc that a program without an OS needs. */
  link?: string[];
  exe?: string;
  std: boolean;
};

const args = Bun.argv.slice(2);
function option(name: string): string | undefined {
  const at = args.indexOf(`--${name}`);
  if (at < 0) return undefined;
  const [, value] = args.splice(at, 2);
  if (value === undefined) throw new Error(`--${name} needs a value`);
  return value;
}
if (args.includes("--help")) {
  console.log(
    "bun tools/examples/main.ts [--xlc FILE] [--std DIR] [--packages DIR] [--target NAME] [--opt LIST] [pattern...]\n" +
      "Defaults: build/xlc, the stdlib of the harness, no packages, every target, O0,O3.",
  );
  process.exit(0);
}
const xlc = resolve(option("xlc") ?? join(REPO, "build/xlc"));
const stdDir = option("std");
const packagesDir = option("packages");
const onlyTarget = option("target");
const levels = (option("opt") ?? "O0,O3").split(",");
const patterns = args;

const work = mkdtempSync(join(tmpdir(), "xlc-examples-"));
process.on("exit", () => rmSync(work, { recursive: true, force: true }));

/** Runs a program to its end. `code` is null when it was ended by a signal or by the time limit. */
function run(command: string[], options: { input?: string; seconds?: number; cwd?: string; env?: Record<string, string> } = {}): Promise<Output> {
  return new Promise((done) => {
    const [program = "", ...rest] = command;
    const child = spawn(program, rest, { cwd: options.cwd, env: options.env ?? process.env, timeout: (options.seconds ?? 120) * 1000, killSignal: "SIGKILL" });
    let out = "";
    let err = "";
    child.stdout.on("data", (part) => (out += part));
    child.stderr.on("data", (part) => (err += part));
    child.on("error", (error) => done({ code: null, out, err: String(error) }));
    child.on("close", (code) => done({ code, out, err }));
    child.stdin.on("error", () => {});
    child.stdin.end(options.input ?? "");
  });
}

// ---- targets

const mac = process.platform === "darwin";
const arm = process.arch === "arm64";
function first(...programs: string[]): string[] | undefined {
  const found = programs.find((program) => Bun.which(program));
  return found ? [found] : undefined;
}
/** A 64-bit program of this OS: started as it is, through Rosetta on a Mac, or through QEMU. */
const own = (isArm: boolean): string[] | undefined =>
  isArm === arm ? [] : mac ? (isArm ? undefined : []) : first(isArm ? "qemu-aarch64" : "qemu-x86_64");
const qemuArm = first("qemu-system-arm");
const board = (machine: string) => qemuArm && [...qemuArm, "-M", machine, "-semihosting", "-display", "none", "-kernel"];

const TARGETS: Record<string, Target> = {
  x64: {
    triple: mac ? "x86_64-apple-darwin" : "x86_64-unknown-linux-gnu",
    run: own(false),
    clang: [mac ? "--target=x86_64-apple-macos11" : "--target=x86_64-linux-gnu"],
    std: true,
  },
  a64: {
    triple: mac ? "aarch64-apple-darwin" : "aarch64-unknown-linux-gnu",
    run: own(true),
    clang: [mac ? "--target=arm64-apple-macos11" : "--target=aarch64-linux-gnu"],
    std: true,
  },
  arm: { triple: "armv7-unknown-linux-gnueabihf", run: first("qemu-arm"), clang: ["--target=armv7-linux-gnueabihf"], std: true },
  i686: {
    triple: "i686-unknown-linux-gnu",
    run: mac ? undefined : arm ? first("qemu-i386") : [],
    clang: ["--target=i686-linux-gnu", "-msse2", "-mfpmath=sse"],
    std: true,
  },
  win: { triple: "x86_64-pc-windows-msvc", run: first("kr", "wine64", "wine"), clang: ["--target=x86_64-pc-windows-msvc"], exe: ".exe", std: true },
  wasm: { triple: "wasm32-wasip1", run: first("node")?.concat("--no-warnings", join(work, "wasi.mjs")), exe: ".wasm", std: true },
  "cortex-m3": {
    triple: "thumbv7m-none-eabi",
    run: board("mps2-an385"),
    link: ["--link-arg", "-Wl,--image-base=0", "--link-arg", "-Wl,-Tdata=0x20000000"],
    std: false,
  },
  "cortex-m4": {
    triple: "thumbv7em-none-eabihf",
    run: board("netduinoplus2"),
    link: ["--link-arg", "-Wl,--image-base=0x08000000", "--link-arg", "-Wl,-Tdata=0x20000000"],
    std: false,
  },
  "driver-x64": { triple: "x86_64-pc-windows-msvc", std: false },
  "driver-a64": { triple: "aarch64-pc-windows-msvc", std: false },
};
const GROUPS: Record<string, string[]> = {
  all: ["x64", "a64", "arm", "i686", "win", "wasm"],
};
const host = arm ? "a64" : "x64";
/** Wine ends early when the environment has a very long value, so a program gets a short one. */
const shortEnv: Record<string, string> = { WINEDEBUG: "-all" };
for (const key of ["HOME", "PATH", "TMPDIR", "WINEPREFIX", "USER"]) {
  const value = process.env[key];
  if (value) shortEnv[key] = value;
}

writeFileSync(
  join(work, "wasi.mjs"),
  `import { WASI } from "node:wasi";
import { readFileSync } from "node:fs";
const wasi = new WASI({ version: "preview1", args: ["example"] });
const module = await WebAssembly.compile(readFileSync(process.argv[2]));
process.exit(wasi.start(await WebAssembly.instantiate(module, wasi.getImportObject())));
`,
);

// ---- the compiler

let stdFlags: string[] = [];
async function readStdFlags(): Promise<void> {
  if (stdDir) {
    stdFlags = ["-M", `std=${resolve(stdDir)}`, "--import", "std", "-DfeatureDefaultAllocator=true"];
    return;
  }
  const said = await run([process.execPath, join(REPO, "tools/harness/main.ts"), "flags"], { seconds: 600 });
  if (said.code !== 0) throw new Error(`the harness gives no stdlib:\n${said.err}`);
  stdFlags = said.out.trim().split(/\s+/);
}

/** The `-M` options for the packages an example names, or the name of one that is not there. */
function packageFlags(example: Example): string[] | string {
  const flags: string[] = [];
  for (const name of example.field("packages")) {
    const dir = packagesDir && join(resolve(packagesDir), name, "src");
    if (!dir || !existsSync(dir)) return name;
    flags.push("-M", `${name}=${dir}`, "-M", `github.com/hasirciogluhq/${name}=${dir}`);
  }
  return flags;
}
function rootFlags(example: Example): string[] {
  return example.field("roots").flatMap((root) => {
    const [name, dir = ""] = root.split("=");
    return ["-M", `${name}=${resolve(dirname(example.file), dir)}`];
  });
}
function compile(file: string, flags: string[], seconds = 300): Promise<Output> {
  return run([xlc, file, ...flags, `--log=${join(work, "log.json")}`], { cwd: work, seconds });
}
/** `code@line` of each diagnostic that `--check` gives, sorted. */
async function check(file: string, flags: string[]): Promise<string[]> {
  const said = await compile(file, [...flags, "--check", "--diag-format", "json"]);
  if (said.code === null) return ["xlc crashed"];
  const found: string[] = [];
  for (const line of (said.out + said.err).split("\n")) {
    if (!line.startsWith("{")) continue;
    const at = JSON.parse(line) as { code: string; labels?: { line: number }[] };
    found.push(`${at.code}@${at.labels?.[0]?.line ?? 0}`);
  }
  return found.sort();
}
const firstError = (said: Output) => (said.out + said.err).split("\n").find((line) => /^(error|warning)/.test(line)) ?? `exit ${said.code}`;

// ---- what an example can expect; each gives undefined when it holds, or what is wrong

async function runs(example: Example, name: string, target: Target, flags: string[], file = example.file): Promise<string | undefined> {
  for (const level of levels) {
    const exe = join(work, `${basename(file, ".xl")}-${name}-${level}${target.exe ?? ""}`);
    const objects: string[] = [];
    for (const source of example.field("c")) {
      const object = join(work, `${source}-${name}-${level}.o`);
      const clang = [
        "clang", ...(target.clang ?? []), `-${level}`, "-w", "-ffreestanding", "-fno-stack-protector", "-fno-builtin",
        "-fno-asynchronous-unwind-tables", "-c", join(dirname(example.file), source), "-o", object,
      ];
      const said = await run(clang);
      if (said.code !== 0) return `clang: ${said.err.split("\n")[0]}`;
      objects.push(object);
    }
    const built = await compile(file, [...objects, ...flags, "--target", target.triple, ...(target.link ?? []), `-${level}`, "-o", exe]);
    if (built.code !== 0) return `${level}: ${built.code === null ? "xlc crashed" : firstError(built)}`;
    const said = await run([...(target.run ?? []), exe], { env: shortEnv, seconds: 100 });
    if (said.code !== 0) return `${level}: ${said.code === null ? "crashed or did not end" : `exit ${said.code}`}`;
  }
  return undefined;
}

async function refused(example: Example, flags: string[], codes: string[]): Promise<string | undefined> {
  const found = await check(example.file, flags);
  if (found.includes("xlc crashed")) return "xlc crashed";
  const errors = found.filter((each) => each.startsWith("E"));
  if (errors.length === 0) return "compiled without an error";
  const other = errors.filter((each) => codes.length > 0 && !codes.includes(each.split("@")[0] ?? ""));
  return other.length > 0 ? `another error: ${other.join(" ")}` : undefined;
}

async function marks(example: Example, flags: string[]): Promise<string | undefined> {
  const wanted = example.text.split("\n").flatMap((line, at) => {
    const mark = /\/\/ expect: \w+\[(\w+)\]/.exec(line);
    return mark ? [`${mark[1]}@${at + 1}`] : [];
  });
  const found = await check(example.file, flags);
  const missing = wanted.filter((each) => !found.includes(each));
  const extra = found.filter((each) => !wanted.includes(each));
  if (missing.length + extra.length === 0) return undefined;
  return `missing: ${missing.join(" ") || "-"}; not expected: ${extra.join(" ") || "-"}`;
}

async function proofs(example: Example, flags: string[], want: string): Promise<string | undefined> {
  const said = await compile(example.file, [...flags, "--verify"], 600);
  if (said.code === null) return "xlc crashed";
  if (want === "warned") return said.code !== 0 || /^(warning|error)/m.test(said.out + said.err) ? undefined : `exit 0: ${said.out.trim()}`;
  const names = [...example.text.matchAll(/@proof fn (\w+)/g)].map((match) => match[1] ?? "");
  const proved = names.filter((name) => said.out.includes(`proof ${name}: ok`));
  const wrong = want === "all" ? names.filter((name) => !proved.includes(name)) : proved;
  return wrong.length > 0 ? `${want === "all" ? "not proved" : "proved, but false"}: ${wrong.join(" ")}` : undefined;
}

/** The program prints a program, which is built and run. */
async function source(example: Example, target: Target, flags: string[]): Promise<string | undefined> {
  const writer = join(work, "writer");
  const built = await compile(example.file, [...flags, "--target", target.triple, "-o", writer]);
  if (built.code !== 0) return firstError(built);
  const said = await run([...(target.run ?? []), writer]);
  if (said.code !== 0) return `the writer: exit ${said.code}`;
  const file = join(work, `${example.name.replaceAll("/", "-")}-written.xl`);
  writeFileSync(file, said.out);
  return runs(example, "written", target, flags, file);
}

/** A server that is asked one thing at a time. An answer is undefined when the server has ended. */
function serve(flags: string[]) {
  const child = spawn(xlc, ["--serve", ...flags], { cwd: work });
  let ended: string | undefined;
  let rest = "";
  const waiting = new Map<number, (answer: Record<string, unknown> | undefined) => void>();
  child.stdin.on("error", () => {});
  child.stderr.resume();
  child.on("close", (code, signal) => {
    ended = signal ?? `exit ${code}`;
    for (const done of waiting.values()) done(undefined);
  });
  child.stdout.on("data", (part) => {
    const lines = (rest + part).split("\n");
    rest = lines.pop() ?? "";
    for (const line of lines) {
      const answer = JSON.parse(line) as Record<string, unknown>;
      const done = waiting.get(answer.id as number);
      waiting.delete(answer.id as number);
      done?.(answer);
    }
  });
  let last = 0;
  return {
    ask(request: Record<string, unknown>): Promise<Record<string, unknown> | undefined> {
      if (ended !== undefined) return Promise.resolve(undefined);
      const id = ++last;
      return new Promise((done) => {
        const timer = setTimeout(() => { ended = "no answer"; child.kill("SIGKILL"); done(undefined); }, 60_000);
        waiting.set(id, (answer) => { clearTimeout(timer); done(answer); });
        child.stdin.write(`${JSON.stringify({ id, ...request })}\n`);
      });
    },
    why: () => ended ?? "running",
    stop: () => child.kill("SIGKILL"),
  };
}

async function serverRemarks(example: Example, flags: string[], times: number): Promise<string | undefined> {
  const server = serve(flags);
  try {
    const path = example.file;
    if (!(await server.ask({ request: "open", path, version: 1, text: example.text }))) throw new Error(`the server does not start: ${server.why()}`);
    for (let n = 1; n <= times; n++) {
      const answer = await server.ask({ request: "remarks", path, line: 1, endLine: example.text.split("\n").length });
      if (!answer) return `the server ended at request ${n}: ${server.why()}`;
    }
    return undefined;
  } finally {
    server.stop();
  }
}

/** The changes of `// edit: OLD | NEW`, or of `// change: FILE | OLD | NEW`. */
const changesOf = (example: Example, key: string) =>
  example.text.split("\n").filter((line) => line.startsWith(`// ${key}: `)).map((line) => line.slice(key.length + 5).split(" | "));
/** Replaces `old` in the code, which starts after the comment lines at the top. It has to stand there once. */
function replaceOnce(text: string, old: string, replacement: string): string {
  const start = text.search(/^(?!\/\/)/m);
  const at = text.indexOf(old, start);
  if (at < 0 || text.indexOf(old, at + 1) >= 0) throw new Error(`"${old}" has to be there once`);
  return text.slice(0, at) + replacement + text.slice(at + old.length);
}

async function serverCheck(example: Example, flags: string[]): Promise<string | undefined> {
  const file = join(work, "edited.xl");
  const server = serve(flags);
  try {
    let text = example.text;
    let wrongTexts = 0;
    for (const [step, change] of [undefined, ...changesOf(example, "edit")].entries()) {
      if (change) text = replaceOnce(text, change[0] ?? "", change[1] ?? "");
      writeFileSync(file, text);
      const wanted = await check(file, flags);
      if (wanted.length > 0) wrongTexts++;
      await server.ask({ request: step === 0 ? "open" : "change", path: file, version: step, text });
      const answer = (await server.ask({ request: "check", path: file })) as
        | { files?: { diagnostics: { code: string; line?: number; labels?: { line: number }[] }[] }[] }
        | undefined;
      if (!answer) return `the server ended at step ${step}: ${server.why()}`;
      const found = (answer.files ?? []).flatMap((each) => each.diagnostics).map((each) => `${each.code}@${each.labels?.[0]?.line ?? each.line ?? 0}`).sort();
      if (found.join() !== wanted.join()) return `step ${step}: the server says ${found.join(" ") || "nothing"}, --check ${wanted.join(" ") || "nothing"}`;
    }
    return wrongTexts === 0 ? "no edit made an error, so nothing was compared" : undefined;
  } finally {
    server.stop();
  }
}

async function incremental(example: Example, target: Target, flags: string[]): Promise<string | undefined> {
  const dir = join(work, "incremental-build");
  mkdirSync(dir, { recursive: true });
  const files = new Map<string, string>([[basename(example.file), example.text]]);
  const changes = changesOf(example, "change");
  for (const [file = ""] of changes) files.set(file, readFileSync(join(dirname(example.file), file), "utf8"));
  const caches = ["--incremental", "--cache-dir", join(dir, "cache"), "--shared-cache-dir", join(dir, "shared")];
  const seen = new Set<string>();
  for (const level of levels) {
    const texts = new Map(files);
    for (const [step, change] of [undefined, ...changes].entries()) {
      if (change) {
        const [file = "", old = "", replacement = ""] = change;
        texts.set(file, replaceOnce(texts.get(file) ?? "", old, replacement));
      }
      for (const [file, text] of texts) {
        mkdirSync(dirname(join(dir, file)), { recursive: true });
        writeFileSync(join(dir, file), text);
      }
      const printed: string[] = [];
      for (const [kind, more] of [["cached", caches], ["whole", ["--no-cache"]]] as const) {
        const exe = join(dir, kind);
        const built = await compile(join(dir, basename(example.file)), [...flags, ...more, "--target", target.triple, `-${level}`, "-o", exe]);
        if (built.code !== 0) return `${level}, step ${step}, ${kind}: ${firstError(built)}`;
        const said = await run([...(target.run ?? []), exe]);
        printed.push(`${said.code} ${said.out}`);
      }
      if (printed[0] !== printed[1]) return `${level}, step ${step}: with a cache\n${printed[0]}\nwithout\n${printed[1]}`;
      seen.add(printed[0] ?? "");
    }
  }
  return seen.size < changes.length ? "some changes do not change what is printed, so they test nothing" : undefined;
}

/** Builds a driver and reads its sections and imports. */
async function driver(example: Example, target: Target, flags: string[]): Promise<string | undefined> {
  for (const level of levels) {
    const image = join(work, `${basename(example.file, ".xl")}-${level}.sys`);
    const lib = join(REPO, "test/e2e/driver/kernel/ntoskrnl.def");
    const built = await compile(example.file, [lib, ...flags, "--emit=driver", "--target", target.triple, `-${level}`, "-o", image]);
    if (built.code !== 0) return `${level}: ${firstError(built)}`;
    const said = await run(["llvm-readobj", "--sections", "--coff-imports", image]);
    if (said.code !== 0) return "llvm-readobj cannot read the image";
    const sections = said.out.split("Section {").slice(1);
    if (sections.length === 0) return "no section found";
    for (const section of sections) {
      const name = /Name: (\S+)/.exec(section)?.[1];
      if (section.includes("IMAGE_SCN_MEM_WRITE") && section.includes("IMAGE_SCN_MEM_EXECUTE")) return `${name} is writable and executable`;
      if (name === "INIT" && !section.includes("IMAGE_SCN_MEM_DISCARDABLE")) return "INIT is not discardable";
    }
    const imports = [...said.out.matchAll(/Import \{\s+Name: (\S+)/g)].map((match) => match[1]);
    if (imports.join() !== "ntoskrnl.exe") return `imports ${imports.join(" ") || "nothing"}`;
  }
  return undefined;
}

// ---- the examples

function readExample(file: string): Example | undefined {
  const text = readFileSync(file, "utf8");
  const head = new Map<string, string>();
  for (const line of text.split("\n")) {
    if (!line.startsWith("//")) break;
    const field = /^\/\/ (\w+): (.*)$/.exec(line);
    if (field && !head.has(field[1] ?? "")) head.set(field[1] ?? "", field[2] ?? "");
  }
  if (!head.has("area")) return undefined; // a module that an example imports
  const field = (key: string) => (head.get(key) ?? "").split(/\s+/).filter(Boolean);
  return {
    file,
    name: relative(EXAMPLES, file).replace(/\.xl$/, ""),
    text,
    targets: field("targets").flatMap((name) => GROUPS[name] ?? [name]),
    expect: head.get("expect") ?? "",
    known: (head.get("known") ?? "").split(",").flatMap((part) => {
      const known = /^\s*(\S+ )?(\S+)\s*$/.exec(part);
      return known ? [{ target: (known[1] ?? "").trim(), issue: known[2] ?? "" }] : [];
    }),
    field,
  };
}

function check1(example: Example, name: string, target: Target, flags: string[]): Promise<string | undefined> {
  const [what, ...rest] = example.expect.split(/\s+/);
  if (name.startsWith("driver-")) return driver(example, target, flags);
  if (what === "refused") return refused(example, flags, rest);
  if (what === "marks" || what === "quiet") return marks(example, flags);
  if (what === "proofs") return proofs(example, flags, rest[0] ?? "all");
  if (what === "source") return source(example, target, flags);
  if (what === "incremental") return incremental(example, target, flags);
  if (what === "server") return rest[0] === "check" ? serverCheck(example, flags) : serverRemarks(example, flags, Number(rest[1]));
  if (what) throw new Error(`${example.name}: unknown expectation \`${what}\``);
  return runs(example, name, target, flags);
}

if (!existsSync(xlc)) {
  console.error(`${xlc} is not there: bun tools/harness/main.ts build -o build/xlc`);
  process.exit(2);
}
await readStdFlags();
const files = readdirSync(EXAMPLES,{ recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".xl")).sort();
const count = { ok: 0, known: 0, skipped: 0, failed: 0 };
for (const file of files) {
  const example = readExample(join(EXAMPLES, file));
  if (!example || (patterns.length > 0 && !patterns.some((pattern) => example.name.includes(pattern)))) continue;
  // What only asks the compiler has the target `x64`, and runs on the CPU this machine has.
  const names = example.expect ? [host] : example.targets;
  for (const name of names) {
    if (onlyTarget && name !== onlyTarget) continue;
    const target = TARGETS[name];
    if (!target) throw new Error(`${example.name}: unknown target \`${name}\``);
    const say = (state: string, why = "") => console.log(`${state.padEnd(7)} ${example.name} ${name}${why && `: ${why}`}`);
    const packages = packageFlags(example);
    const missing =
      typeof packages === "string" ? `package ${packages} (--packages DIR)`
      : name.startsWith("driver-") ? (Bun.which("llvm-readobj") ? "" : "llvm-readobj")
      : !target.run ? "nothing here can run it"
      : example.field("c").length > 0 && !Bun.which("clang") ? "clang"
      : "";
    if (missing) {
      count.skipped++;
      say("skipped", missing);
      continue;
    }
    const usesStd = target.std && example.field("std")[0] !== "none";
    const flags = [...(usesStd ? stdFlags : []), ...(packages as string[]), ...rootFlags(example)];
    const wrong = await check1(example, name, target, flags);
    const known = example.known.find((each) => each.target === "" || each.target === name);
    if (known && wrong) { count.known++; say("known", `${known.issue}, ${wrong}`); }
    else if (known) { count.failed++; say("FIXED", `${known.issue} no longer fails here, take the \`known\` line away`); }
    else if (wrong) { count.failed++; say("FAILED", wrong); }
    else { count.ok++; say("ok"); }
  }
}
console.log(`${count.ok} ok, ${count.known} fail as known, ${count.skipped} skipped, ${count.failed} failed`);
process.exit(count.failed > 0 ? 1 : 0);
