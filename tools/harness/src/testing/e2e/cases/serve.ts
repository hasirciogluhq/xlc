// xlc --serve (docs/serve.md): the process an editor talks to, driven over its stdin and stdout. Every
// server names a shared root below the directory of its case, so the cache of the user is never touched.
import { chmod, mkdir, readdir, rm } from "node:fs/promises";
import { basename, join } from "pathe";
import { readText, write } from "../../../lib/fs";
import { bad, type E2eCase, ok, single, type Verdict } from "../check";
import type { E2eEnv } from "../env";
import { filesBelow } from "./cache";
import { Dice, RandomProgram } from "./serve-random";

/** Stands in a text only an editor has. */
const MARK = "onlyInTheEditor";
const ANSWER_MS = 60_000;

const SOURCES = {
  "app/main.xl": `from "pkg" import one
from "./part" import part

@entry fn main() -> i32 {
    return part() + one()
}
`,
  "app/part.xl": `export fn part() -> i32 {
    return 41
}
`,
  "pkg/index.xl": `from "dep" import unit

export fn one() -> i32 {
    return unit()
}
`,
  "dep/index.xl": `export fn unit() -> i32 {
    return 1
}
`,
} as const;
type Name = keyof typeof SOURCES;

interface FileReport {
  path: string;
  version?: number;
  diagnostics: { code: string }[];
}

interface Row {
  kind: string;
  name: string;
  signature: string;
  type: string;
  module: string;
  doc: string;
  file?: string;
  line?: number;
  column?: number;
  value?: string;
  layout?: { size: number; align: number; padding: number; offset?: number; repr?: string; otherSize?: number };
}

interface Hint {
  kind: string;
  line: number;
  column: number;
  text: string;
  repr?: string;
}

export interface Message {
  hints?: Hint[];
  id?: number | string | null;
  ok?: boolean;
  path?: string;
  version?: number;
  files?: FileReport[];
  rows?: Row[];
  more?: boolean;
  calls?: { row: Row; places: { file: string; line: number; column: number }[] }[];
  cancelled?: boolean;
  symbols?: Outlined[];
  signatures?: { label: string; parameters: { start: number; end: number }[] }[];
  active?: number;
  parameter?: number;
  tokens?: [number, number, number, string, string[]][];
  error?: { code: string; message: string };
  event?: string;
  stage?: string;
  done?: number;
  total?: number;
  percent?: number;
  package?: string;
}

/** What a case expects and did not get. */
class Unmet extends Error {}

export function expect(yes: boolean, why: string, got?: unknown): void {
  if (!yes) throw new Unmet(got === undefined ? why : `${why}\n${JSON.stringify(got)}`);
}

/** The sources on disk, and the texts and versions the editor has. */
export class Program {
  readonly versions = new Map<string, number>();

  private constructor(
    readonly env: E2eEnv,
    readonly dir: string,
    readonly packages: readonly string[],
    readonly shared: string,
  ) {}

  static async create(env: E2eEnv, name: string, sources: Record<string, string> = SOURCES, packages: readonly string[] = ["pkg", "dep"]): Promise<Program> {
    const dir = await env.dir(name);
    const p = new Program(env, dir, packages, join(dir, "shared"));
    for (const [file, text] of Object.entries(sources)) {
      await env.dir(join(name, file, ".."));
      await write(p.file(file), text);
    }
    return p;
  }

  file(name: string): string {
    return join(this.dir, name);
  }

  get roots(): string[] {
    return this.packages.flatMap((p) => ["-M", `${p}=${join(this.dir, p)}`]);
  }

  /** Waits until the shared cache root holds a unit of each of `packages`. */
  async unitsOf(...packages: string[]): Promise<void> {
    const end = Date.now() + ANSWER_MS;
    for (;;) {
      const files = await readdir(this.shared, { recursive: true }).catch(() => [] as string[]);
      const missing = packages.filter((name) => !files.some((f) => basename(f).startsWith(`${name}-`) && f.endsWith(".xlu")));
      if (missing.length === 0) return;
      if (Date.now() > end) throw new Unmet(`no unit of ${missing.join(", ")} in the shared root\n${files.join("\n")}`);
      await Bun.sleep(20);
    }
  }

  /** The diagnostics of `xlc --check` of `name` on the texts of the disk, one JSON text each. */
  async checkedByNew(name: string): Promise<string[]> {
    const r = await this.env.build([this.file(name), "--check", "--diag-format", "json", ...this.roots]);
    expect(r.code === 0 || r.code === 1, `xlc --check ended with ${r.code}`);
    return r.output.split("\n").filter((l) => l.startsWith("{"));
  }

  /** The diagnostics of `xlc --check` of `name` while the disk has `text` in it, one JSON text each. */
  async fresh(name: Name, text: string): Promise<string[]> {
    await write(this.file(name), text);
    const lines = await this.checkedByNew(name);
    await write(this.file(name), SOURCES[name]);
    return lines;
  }
}

/** The editor's side of one server. */
export class Client {
  readonly messages: Message[] = [];
  readonly #process: Bun.Subprocess<"pipe", "pipe", "pipe">;
  readonly #stderr: Promise<string>;
  readonly #reading: Promise<void>;
  #wake: () => void = () => {};
  #ids = 0;

  constructor(
    readonly program: Program,
    args: readonly string[] = [],
  ) {
    const argv = [program.env.xlc.path, "--serve", ...program.roots, "--shared-cache-dir", program.shared, ...args];
    this.#process = Bun.spawn(argv, { cwd: program.dir, stdin: "pipe", stdout: "pipe", stderr: "pipe" });
    this.#stderr = new Response(this.#process.stderr).text();
    this.#reading = this.#read();
  }

  async #read(): Promise<void> {
    const decoder = new TextDecoder();
    let rest = "";
    for await (const part of this.#process.stdout) {
      const lines = (rest + decoder.decode(part, { stream: true })).split("\n");
      rest = lines.pop()!;
      // A line that is no JSON fails the case here: stdout carries the protocol alone.
      for (const line of lines) this.messages.push(JSON.parse(line) as Message);
      this.#wake();
    }
  }

  raw(...lines: string[]): void {
    this.#process.stdin.write(lines.map((l) => `${l}\n`).join(""));
    this.#process.stdin.flush();
  }

  /** The line of an edit: `open` for the first one of a file. */
  edit(name: string, text: string): string {
    const versions = this.program.versions;
    const version = (versions.get(name) ?? 0) + 1;
    const request = version === 1 ? "open" : "change";
    versions.set(name, version);
    return JSON.stringify({ request, path: this.program.file(name), version, text });
  }

  request(request: string, members: object = {}): { id: number; line: string } {
    const id = ++this.#ids;
    return { id, line: JSON.stringify({ id, request, ...members }) };
  }

  close(name: string): string {
    this.program.versions.delete(name);
    return JSON.stringify({ request: "close", path: this.program.file(name) });
  }

  check(name: string): { id: number; line: string } {
    return this.request("check", { path: this.program.file(name) });
  }

  /** A question about the place of `^` in `marked`, and the edit that gives the editor that text. */
  ask(request: "symbol" | "complete", name: Name, marked: string): { id: number; line: string; edit: string } {
    const before = marked.slice(0, marked.indexOf("^")).split("\n");
    const column = Buffer.byteLength(before.at(-1)!) + 1;
    const edit = this.edit(name, marked.replace("^", ""));
    return { ...this.request(request, { path: this.program.file(name), line: before.length, column }), edit };
  }

  /** The rows of the answer to `ask`, which has to be that of the text. */
  async rows(request: "symbol" | "complete", name: Name, marked: string): Promise<Row[]> {
    const q = this.ask(request, name, marked);
    this.raw(q.edit, q.line);
    const a = await this.answer(q.id);
    expect(a.path === this.program.file(name) && a.version === this.program.versions.get(name) && a.rows !== undefined, `no answer to ${marked}`, a);
    return a.rows!;
  }

  /** The first message that `fits`, once it is there. */
  async until(what: string, fits: (m: Message) => boolean): Promise<Message> {
    const end = Date.now() + ANSWER_MS;
    for (;;) {
      const m = this.messages.find(fits);
      if (m) return m;
      const ended = this.#process.exitCode ?? this.#process.signalCode;
      if (Date.now() > end || ended !== null) throw new Unmet(`no ${what}\n${JSON.stringify(this.messages)}\n${ended} ${await this.#stderrNow()}`);
      await new Promise<void>((done) => {
        this.#wake = done;
        setTimeout(done, 100);
      });
    }
  }

  async #stderrNow(): Promise<string> {
    this.#process.kill();
    return this.#stderr;
  }

  answer(id: number): Promise<Message> {
    return this.until(`answer ${id}`, (m) => m.id === id);
  }

  /** Sends the edits with a check of `name`, and waits for the answer. */
  async checked(name: Name, ...edits: string[]): Promise<Message> {
    const c = this.check(name);
    this.raw(...edits, c.line);
    return this.answer(c.id);
  }

  /** Ends the input and waits for the end of the process, whose exit status is returned. */
  async end(): Promise<number> {
    this.#process.stdin.end();
    return this.exited();
  }

  async exited(): Promise<number> {
    const code = await Promise.race([this.#process.exited, Bun.sleep(ANSWER_MS).then(() => -1)]);
    if (code === -1) this.#process.kill();
    await this.#reading;
    const stderr = await this.#stderr;
    expect(stderr === "", "the server wrote to stderr", stderr);
    return code;
  }
}

const codes = (m: Message, file: string): string[] | undefined => m.files?.find((f) => f.path === file)?.diagnostics.map((d) => d.code);

const all = (m: Message): string[] => (m.files ?? []).flatMap((f) => f.diagnostics.map((d) => JSON.stringify(d))).sort();

/** A case whose failed expectation is its result. */
export const talk = (id: string, body: (env: E2eEnv) => Promise<void>): E2eCase =>
  single(`serve-${id}`, async (env): Promise<Verdict> => {
    try {
      await body(env);
      return ok();
    } catch (e) {
      if (!(e instanceof Unmet)) throw e;
      const [why, ...detail] = e.message.split("\n");
      return bad(why!, detail.join("\n"));
    }
  });

/** An error comes and goes with the text of the editor; the disk never has it. */
async function edits(env: E2eEnv): Promise<void> {
  const p = await Program.create(env, "serve-edit");
  const c = new Client(p);
  const main = p.file("app/main.xl");
  const part = p.file("app/part.xl");
  const good = SOURCES["app/main.xl"];
  let a = await c.checked("app/main.xl", c.edit("app/main.xl", good));
  expect(a.version === 1 && a.files?.length === 1 && all(a).length === 0, "a clean program is not clean", a);

  const wrong = good.replace("part() + one()", `part() + ${MARK}`);
  a = await c.checked("app/main.xl", c.edit("app/main.xl", wrong));
  expect(a.version === 2 && codes(a, main)?.join() === "E0706", "the error of the edit is not there", a);
  const fresh = await p.fresh("app/main.xl", wrong);
  expect(JSON.stringify(all(a)) === JSON.stringify(fresh.map((l) => JSON.stringify(JSON.parse(l))).sort()), "not what --check says", [a, fresh]);
  a = await c.checked("app/main.xl", c.edit("app/main.xl", good));
  expect(a.version === 3 && codes(a, main)?.length === 0, "the error stays after its edit is undone", a);

  // In an imported file, which gets a name of its own in the answer and is cleared there.
  a = await c.checked("app/main.xl", c.edit("app/part.xl", SOURCES["app/part.xl"].replace("41", MARK)));
  expect(a.version === 3 && codes(a, part)?.join() === "E0706" && codes(a, main)?.length === 0, "the error of the imported file is not there", a);
  expect(a.files?.find((f) => f.path === part)?.version === 1, "the imported file has another version", a);
  // Closed: the text on disk counts again. The error goes under the name it came with.
  const other = join(p.dir, "app") + "/../app/part.xl";
  c.raw(JSON.stringify({ request: "change", path: other, version: 9, text: MARK }));
  a = await c.checked("app/main.xl");
  expect(codes(a, part)?.length === 0 && codes(a, other)?.length === 1, "the other name of the file is not told", a);
  const close = c.request("close", { path: part });
  a = await c.checked("app/main.xl", close.line);
  expect(codes(a, other)?.length === 0 && (await c.answer(close.id)).ok === true, "the closed file keeps its error", a);
  // The disk changes under a file that is not open, and under one that is.
  await write(part, SOURCES["app/part.xl"].replace("i32", "u8"));
  await write(main, "nonsense");
  a = await c.checked("app/main.xl");
  expect(codes(a, main)?.join() === "E0601", "the new text on disk is not read, or that of an open file is", a);
  expect((await c.end()) === 0, "the server did not end well");
}

/** What nobody needs any more is not answered with diagnostics. */
async function cancels(env: E2eEnv): Promise<void> {
  const p = await Program.create(env, "serve-cancel");
  const c = new Client(p);
  const good = SOURCES["app/main.xl"];
  const first = c.check("app/main.xl");
  const cancel = c.request("cancel", { cancels: first.id });
  c.raw(c.edit("app/main.xl", good), first.line, cancel.line);
  const a = await c.answer(first.id);
  expect(a.cancelled === true && a.version === 1 && a.files === undefined, "the check was not cancelled", a);
  expect((await c.answer(cancel.id)).ok === true, "the cancel was not answered");

  // Edits without a pause, some while a check runs: each check has one answer, and the last one counts.
  const asked: number[] = [];
  for (let i = 0; i < 20; i++) {
    const check = c.check("app/main.xl");
    c.raw(c.edit("app/main.xl", i % 2 ? good : good.replace("one()", MARK)), check.line);
    asked.push(check.id);
    if (i % 3 === 0) await Bun.sleep(5);
  }
  const last = await c.answer(asked.at(-1)!);
  expect(last.version === 21 && all(last).length === 0, "the last answer is not that of the last text", last);
  for (const [i, id] of asked.entries()) {
    const answers = c.messages.filter((m) => m.id === id);
    expect(answers.length === 1 && answers[0]!.version === i + 2, `check ${id} has not one answer with its version`, answers);
    const clean = answers[0]!.cancelled || (all(answers[0]!).length === 0) === (i % 2 === 1);
    expect(clean, `check ${id} has the diagnostics of another version`, answers);
  }
  const quit = c.request("shutdown");
  c.raw(quit.line);
  expect((await c.answer(quit.id)).ok === true && (await c.exited()) === 0, "the shutdown failed");
}

/** Nothing a client says ends the server but a shutdown and the end of the input. */
async function errors(env: E2eEnv): Promise<void> {
  const p = await Program.create(env, "serve-errors");
  const c = new Client(p);
  const main = p.file("app/main.xl");
  c.raw("{\"id\":", "", JSON.stringify({ id: "x", request: "format" }), JSON.stringify({ request: "change", path: main, version: 2, text: "" }));
  const codeOf = (code: string) => c.until(code, (m) => m.error?.code === code);
  expect((await codeOf("bad-json")).id === null, "a broken line has an id");
  expect((await codeOf("unknown-request")).id === "x", "an unknown request is not answered with its id");
  await codeOf("not-open");
  const absent = c.request("check", { path: join(p.dir, "absent.xl") });
  c.raw(absent.line);
  expect((await c.answer(absent.id)).error?.code === "unreadable", "a root file that is not there is no error");
  if (env.os !== "windows" && process.getuid?.() !== 0) {
    // xlc panics on a file it cannot read.
    await chmod(p.file("app/part.xl"), 0);
    const a = await c.checked("app/main.xl");
    await chmod(p.file("app/part.xl"), 0o644);
    expect(a.error?.code === "panic", "a panic is no error answer", a);
  }
  // Still there, and what was asked before the end of the input is answered.
  const good = c.check("app/main.xl");
  c.raw(good.line);
  expect((await c.end()) === 0, "the server did not end well");
  const a = await c.answer(good.id);
  expect(a.version === undefined && all(a).length === 0, "the check after the errors is wrong", a);
}

const MAIN = `from "pkg" import one
from "./part" import part, Animal, level, sql, larger

/// Of this file.
fn scaled(x: i32, by: i32 = 3) -> i32 { return x * by }

@entry fn main() -> i32 {
    local pet = Animal()
    return part() + one()
}
`;
const PART = `/// The answer.
export fn part() -> i32 { return 41 }

export class Animal {
    age: i32 ///< in years
    fn init(self) { self.age = 1 }
    /// Counted from birth.
    fn years(self) -> i32 { return self.age }
}

/// How loud.
@attribute export fn level(decl: str, amount: i64 = 1, loud: bool = false) -> str { return "" }

@macro export fn sql(input: str) -> str { return input }

/// The larger one.
export macro larger(a: expr, b: expr) { a > b ? a : b }
`;

/** The editor has other texts than the disk, which has none of the names asked for. */
async function editor(env: E2eEnv, name: string): Promise<{ p: Program; c: Client; main: (code: string) => string }> {
  const p = await Program.create(env, name);
  const c = new Client(p);
  c.raw(c.edit("app/part.xl", PART));
  return { p, c, main: (code) => MAIN.replace("return part() + one()", code) };
}

const brief = (rows: Row[]): string => rows.map((r) => `${r.kind} ${r.signature || r.name}`).join("; ");
const isName = (r: Row): boolean => r.kind !== "keyword";

/** What a name is, in the text of the editor and in a unit. */
async function symbols(env: E2eEnv): Promise<void> {
  const { p, c, main } = await editor(env, "serve-symbol");
  const part = p.file("app/part.xl");
  const cases: [code: string, wanted: string, file: string, place: string][] = [
    ["return pa^rt()", "function export fn part() -> i32", part, "2:11"],
    ["return ^scaled(1)", "function fn scaled(x: i32, by: i32 = 3) -> i32", p.file("app/main.xl"), "5:4"],
    ["return pet^.age", "variable pet: Animal", p.file("app/main.xl"), "8:11"],
    ["return pet.^age", "field age: i32", part, "5:5"],
    ["return pet.years^()", "method fn years(self) -> i32", part, "8:8"],
    ["return larger!(pet.^age, 2)", "field age: i32", part, "5:5"],
    ["return sql!(pe^t.age + 1)", "variable pet: Animal", p.file("app/main.xl"), "8:11"],
    ["return ^larger!(1, 2)", "macro export macro larger(a: expr, b: expr)", part, "17:14"],
    ["return s^ql!(1)", "macro export fn sql(input: str) -> str", part, "14:18"],
    // The rest of the line does not parse.
    ["return o^ne() +", "function export fn one() -> i32", p.file("pkg/index.xl"), "3:11"],
  ];
  const run = async () => {
    for (const [code, wanted, file, place] of cases) {
      const rows = await c.rows("symbol", "app/main.xl", main(code));
      const at = rows.map((r) => `${r.file} ${r.line}:${r.column}`).join();
      expect(brief(rows) === wanted && at === `${file} ${place}`, `${code} is not ${wanted} at ${file} ${place}`, rows);
    }
    // What the compiler has computed is the same for a type of a unit.
    const [field] = await c.rows("symbol", "app/main.xl", main("return pet.^age"));
    const [pet] = await c.rows("symbol", "app/main.xl", main("return ^pet.age"));
    expect(field?.layout?.offset === 0 && field.layout.size === 4 && pet?.layout?.size === 4 && pet.layout.repr === "xl", "no layout", [field, pet]);
    const lines = c.request("hints", { path: p.file("app/main.xl"), line: 1, endLine: 99 });
    c.raw(c.edit("app/main.xl", main("return scaled(1)")), lines.line);
    const texts = (await c.answer(lines.id)).hints?.map((h) => h.text).join();
    expect(texts === ": Animal,x:", "the hints are not a type and a parameter", texts);
  };
  await run();
  const used = await c.rows("symbol", "app/main.xl", `${MAIN}@level(amount = 2, lo^ud = true) fn f() { }\n`);
  expect(brief(used) === "parameter loud: bool = false" && used[0]!.type === "bool", "the key of an attribute is not its parameter", used);
  const attribute = await c.rows("symbol", "app/main.xl", `${MAIN}@le^vel(2) fn f() { }\n`);
  expect(attribute[0]?.kind === "attribute" && attribute[0].doc === "How loud." && attribute[0].module !== "", "an attribute is not its function", attribute);
  expect((await c.rows("symbol", "app/main.xl", main("return 1 ^ + 2"))).length === 0, "there is a name in a blank");
  // The same with the packages in units: a place in one is that of its file.
  await c.checked("app/main.xl", c.edit("app/main.xl", MAIN));
  await c.until("end of the filling", (m) => m.stage === "units" && m.percent === 100);
  await run();
  // A name is where the client says it is, also under another name of the file.
  const other = join(p.dir, "app") + "/../app/part.xl";
  c.raw(JSON.stringify({ request: "change", path: other, version: 9, text: PART }));
  const rows = await c.rows("symbol", "app/main.xl", main("return pa^rt()"));
  expect(rows[0]?.file === other, "the file has not the name the client gave it", rows);
  expect((await c.end()) === 0, "the server did not end well");
}

/** What can stand at a place, in code that is being written. */
async function completes(env: E2eEnv): Promise<void> {
  const { p, c, main } = await editor(env, "serve-complete");
  const names = async (marked: string) => (await c.rows("complete", "app/main.xl", marked)).filter(isName).map((r) => r.name);
  const has = async (marked: string, ...wanted: string[]) => {
    const got = await names(marked);
    for (const w of wanted) expect(got.includes(w), `${w} is not offered`, got);
    return got;
  };
  for (const code of ["pet.^", "return scaled(pet.^", "return larger!(pet.^, 1)", "return larger!(1, pet.^", "if pet.^"]) {
    expect((await names(main(code))).join() === "age,years", `not the members of a value: ${code}`);
  }
  const all = await has(main("return ^"), "pet", "scaled", "part", "one", "larger", "sql");
  expect(new Set(all).size === all.length, "a name is offered twice", all);
  await has(MAIN.replace("part, Animal", "part, ^Animal"), "part", "Animal", "level", "sql");
  await has(`${MAIN}@^\nfn f() { }\n`, "level", "inline", "derive");
  await has(`${MAIN}@derive(^) struct A { a: i32 }\n`, "level");
  for (const use of ["@level(^) fn f() { }\n", "@level(^\nfn f() { }\n", "@level(^"]) {
    const rows = await c.rows("complete", "app/main.xl", MAIN + use);
    expect(brief(rows) === "parameter amount: i64 = 1; parameter loud: bool = false", `not the parameters of the attribute: ${use}`, rows);
  }
  expect((await names(`${MAIN}@level(amount = 2, ^) fn f() { }\n`)).join() === "loud", "a parameter that is given is offered");
  const rows = await c.rows("complete", "app/main.xl", main("return larger!(^)"));
  expect(brief(rows.filter((r) => r.kind === "parameter")) === "parameter a: expr; parameter b: expr" && rows.some((r) => r.name === "pet"), "not the parameters of the macro", rows);
  expect((await names(main("// pet.^"))).length === 0, "there are names in a comment");
  // Lines that end in CR LF, and a column that counts bytes.
  await has(main("local \u00fc = 1; pet.^").replaceAll("\n", "\r\n"));

  // Outside of the text, at its end, in an empty one, in a file that is no source.
  const main_ = { path: p.file("app/main.xl") };
  const texts = [MAIN, MAIN.trimEnd(), "", "\n", "\u0000\ufffd(((", "@", "x!("];
  for (const text of texts) {
    c.raw(c.edit("app/main.xl", text));
    const last = text.split("\n");
    for (const [line, column] of [[1, 1], [1, 1e6], [last.length, last.at(-1)!.length + 1], [last.length + 1, 1], [2 ** 40, 2 ** 40]] as const) {
      for (const request of ["symbol", "complete"]) {
        const q = c.request(request, { ...main_, line, column });
        c.raw(q.line);
        expect((await c.answer(q.id)).rows !== undefined, `no answer to ${request} ${line}:${column} of ${JSON.stringify(text)}`, c.messages.at(-1));
      }
      const q = c.request("hints", { ...main_, line: 1, endLine: line });
      c.raw(q.line);
      expect((await c.answer(q.id)).hints !== undefined, `no hints of ${JSON.stringify(text)}`, c.messages.at(-1));
    }
  }
  const absent = c.request("symbol", { path: join(p.dir, "absent.xl"), line: 1, column: 1 });
  const zero = c.request("complete", { ...main_, line: 0, column: 1 });
  c.raw(absent.line, zero.line);
  expect((await c.answer(absent.id)).error?.code === "unreadable", "a file that is not there is no error");
  const directory = { path: join(p.dir, "app"), line: 1, column: 1 };
  for (const request of ["symbol", "complete", "check"]) {
    const q = c.request(request, directory);
    c.raw(q.line);
    expect((await c.answer(q.id)).error?.code === "unreadable", `${request} of a directory is no error`, c.messages.at(-1));
  }
  expect((await c.answer(zero.id)).error?.code === "bad-request", "line 0 is no error");
  expect(!c.messages.some((m) => m.error?.code === "panic"), "a panic", c.messages);
  expect((await c.end()) === 0, "the server did not end well");
}

/** Questions go before checks and checks before units, and an edit cancels the questions about its file. */
async function orders(env: E2eEnv): Promise<void> {
  const { c, main } = await editor(env, "serve-order");
  const check = c.check("app/main.xl");
  const old = c.ask("complete", "app/main.xl", main("pet.^"));
  const now = c.ask("complete", "app/main.xl", main("return pet.a^"));
  const hover = c.request("symbol", { path: c.program.file("app/part.xl"), line: 2, column: 12 });
  // One write: the server has all of it when it looks.
  c.raw(old.edit, old.line, now.edit, check.line, now.line, hover.line);
  const place = (m: Message) => c.messages.indexOf(m);
  const [a, b, h, k] = [await c.answer(old.id), await c.answer(now.id), await c.answer(hover.id), await c.answer(check.id)];
  expect(a.cancelled === true && a.version === 1 && a.rows === undefined, "the question about the old text was answered", a);
  expect(b.version === 2 && b.rows?.length === 2, "the question about the new text was not answered", b);
  expect(h.rows?.[0]?.name === "part" && k.files !== undefined, "an answer is missing", [h, k]);
  expect(place(b) < place(h) && place(h) < place(k), "the check went before a question", c.messages);

  const one = c.request("symbol", { path: c.program.file("app/main.xl"), line: 5, column: 5 });
  const two = c.request("symbol", { path: c.program.file("app/main.xl"), line: 5, column: 5 });
  const cancel = c.request("cancel", { cancels: two.id });
  c.raw(one.line, two.line, cancel.line);
  expect((await c.answer(one.id)).rows?.[0]?.name === "scaled" && (await c.answer(two.id)).cancelled === true, "not the cancelled one was cancelled", c.messages);

  // A client that never pauses gets its units all the same.
  const end = Date.now() + ANSWER_MS;
  const full = (m: Message) => m.stage === "units" && m.percent === 100;
  const asked: number[] = [];
  for (let i = 0; Date.now() < end && !c.messages.some(full); i++) {
    const question = i % 2 ? undefined : c.ask("complete", "app/main.xl", main(`return ${i} + pet.^`));
    const next = question ?? c.check("app/main.xl");
    c.raw(...(question ? [question.edit] : []), next.line);
    asked.push(next.id);
    await c.answer(next.id);
  }
  expect(c.messages.some(full), "the units were never made", c.messages.slice(-5));
  for (const id of asked) expect(c.messages.filter((m) => m.id === id).length === 1, `${id} has not one answer`);
  expect((await c.end()) === 0, "the server did not end well");
}

/** A unit that cannot be written is left out; the others are made. */
async function skips(env: E2eEnv): Promise<void> {
  const p = await Program.create(env, "serve-skip");
  const over = (m: Message) => m.stage === "units" && m.package === undefined;
  const first = new Client(p);
  await first.checked("app/main.xl");
  await first.until("end of the filling", over);
  expect((await first.end()) === 0, "the server did not end well");
  // A directory that is not empty stands where the unit of `pkg` belongs.
  const file = (await filesBelow(p.shared)).find((f) => f.endsWith(".xlu") && f.includes("pkg"))!;
  for (const f of await filesBelow(p.shared)) if (f.endsWith(".xlu")) await rm(f);
  await mkdir(join(file, "in-the-way"), { recursive: true });
  const c = new Client(p);
  const a = await c.checked("app/main.xl");
  const done = await c.until("end of the filling", over);
  expect(done.done === 1 && done.total === 2 && all(a).length === 0, "not all but one unit was made", c.messages);
  const events = c.messages.filter((m) => m.event).length;
  const again = await c.checked("app/main.xl");
  await c.checked("app/main.xl");
  expect(all(again).length === 0 && c.messages.filter((m) => m.event).length === events, "the unit is tried again", c.messages);
  expect((await c.end()) === 0, "the server did not end well");
}

/** An empty shared root is filled between the checks, and no text of the editor gets there. */
async function fills(env: E2eEnv): Promise<void> {
  const p = await Program.create(env, "serve-fill");
  const c = new Client(p);
  const full = (m: Message) => m.stage === "units" && m.percent === 100;
  await c.checked("app/main.xl", c.edit("app/main.xl", `${SOURCES["app/main.xl"]}// ${MARK}\n`));
  await c.until("end of the filling", full);
  const progress = c.messages.filter((m) => m.event === "progress" && m.stage === "units");
  expect(progress.map((m) => `${m.done}/${m.total} ${m.percent} ${m.package ?? ""}`).join() === "0/2 0 dep,1/2 50 pkg,2/2 100 ", "the progress is wrong", progress);
  const units = async () => (await filesBelow(p.shared)).map((f) => basename(f)).filter((f) => f.endsWith(".xlu"));
  expect((await units()).length === 2, "not one unit per package", await units());
  // A package that is edited is compiled with its text, and its unit stays that of the disk.
  const pkg = p.file("pkg/index.xl");
  let a = await c.checked("app/main.xl", c.edit("pkg/index.xl", SOURCES["pkg/index.xl"].replace("return unit()", `return ${MARK}`)));
  expect(codes(a, pkg)?.join() === "E0706", "the error in the edited package is not there", a);
  a = await c.checked("app/main.xl", c.edit("pkg/index.xl", SOURCES["pkg/index.xl"]));
  expect(codes(a, pkg)?.length === 0, "the error in the package stays", a);
  expect((await units()).length === 2, "an unsaved text made a unit", await units());
  // A root file that is closed and not on disk while its packages lack units is no panic.
  await write(p.file("dep/index.xl"), `${SOURCES["dep/index.xl"]}\n`);
  const gone = join(p.dir, "app/new.xl");
  const check = c.request("check", { path: gone });
  c.raw(JSON.stringify({ request: "open", path: gone, version: 1, text: SOURCES["app/main.xl"] }), check.line);
  await c.answer(check.id);
  c.raw(JSON.stringify({ request: "close", path: gone }));
  await c.checked("app/main.xl");
  await c.until("end of the second filling", (m) => full(m) && c.messages.indexOf(m) > c.messages.indexOf(a));
  expect(!c.messages.some((m) => m.error), "a root file that is gone is an error", c.messages);
  expect((await c.end()) === 0, "the server did not end well");
  for (const file of await filesBelow(p.shared)) expect(!(await readText(file)).includes(MARK), `${basename(file)} has an unsaved text`);
}

/** Two servers fill one root at the same time; a third finds all of it. */
async function shares(env: E2eEnv): Promise<void> {
  const p = await Program.create(env, "serve-two");
  const two = [new Client(p), new Client(p)];
  await Promise.all(
    two.map(async (c) => {
      const a = await c.checked("app/main.xl");
      expect(all(a).length === 0, "a server sees an error", a);
      const again = await c.checked("app/main.xl");
      expect(all(again).length === 0, "a server sees an error", again);
    }),
  );
  // An answer says nothing of a filling that has not begun, and a server that finds the root filled by the other one
  // tells of none. So both stay until the units are there: one that ends stops its filling.
  await p.unitsOf("pkg", "dep");
  for (const c of two) expect((await c.end()) === 0, "a server did not end well");
  const third = new Client(p);
  await third.checked("app/main.xl");
  await third.checked("app/main.xl");
  expect((await third.end()) === 0 && !third.messages.some((m) => m.event), "the root was not full", third.messages);
}

/** An answer without what differs between two servers that say the same: the ids, the files told clean, and the
 *  `./` in a path, which a unit does not have. */
function said(m: Message): string {
  const { id: _, files, ...rest } = m;
  const wrong = files?.filter((f) => f.diagnostics.length > 0).sort((a, b) => (a.path < b.path ? -1 : 1));
  return JSON.stringify({ ...rest, files: wrong }).replaceAll("/./", "/");
}

/** After many random edits a server says what a new one says that gets the same texts. XLC_RANDOM_EDITS and
 *  XLC_RANDOM_SEED make a longer or another run. `units`: both read the packages from units, and share a cache root. */
async function randomEdits(env: E2eEnv, units: boolean): Promise<void> {
  const args = units ? [] : ["--no-cache"];
  const count = Number(Bun.env.XLC_RANDOM_EDITS ?? (units ? 20 : 60));
  const seed = Number(Bun.env.XLC_RANDOM_SEED ?? 1);
  const dice = new Dice(seed);
  const random = new RandomProgram(dice);
  const texts = Object.fromEntries(RandomProgram.names.map((n) => [n, random.text(n)!]));
  const p = await Program.create(env, units ? "serve-random-units" : "serve-random", texts, ["lib"]);
  const c = new Client(p, args);
  const open = new Map<string, string>();
  const done: string[] = [];
  let wrong = 0;
  for (let i = 0; i < count; i++) {
    const lines: string[] = [];
    for (let k = dice.below(3); k >= 0; k--) {
      const { name, what } = random.edit();
      const text = random.text(name);
      // In the editor, or on the disk; a file that is gone is gone from both.
      const inEditor = text !== undefined && dice.below(3) !== 0;
      if (inEditor) {
        lines.push(c.edit(name, text));
        open.set(name, text);
      } else {
        if (text === undefined) await rm(p.file(name), { force: true });
        else await write(p.file(name), text);
        if (open.delete(name)) lines.push(c.close(name));
      }
      done.push(`${i}: ${name} ${what} ${inEditor ? "in the editor" : "on disk"}`);
    }
    // Some requests end early; what they had begun to keep has to be whole.
    if (dice.below(4) === 0) {
      const early = c.check(RandomProgram.root);
      c.raw(...lines, early.line);
      if (dice.below(2) === 0) await Bun.sleep(dice.below(12));
      lines.length = 0;
      lines.push(c.request("cancel", { cancels: early.id }).line);
    }
    const asked: { id: number; line: string; request: string; more: object }[] = [];
    const ask = (request: string, more: object) => asked.push({ ...c.request(request, more), request, more });
    if (dice.below(3) !== 0) ask("check", { path: p.file(dice.below(5) === 0 ? dice.one(RandomProgram.names) : RandomProgram.root) });
    const name = dice.one(RandomProgram.names);
    const before = (random.text(name) ?? "").split("\n");
    const line = dice.below(before.length);
    const place = { path: p.file(name), line: line + 1, column: dice.below(before[line]!.length + 1) + 1 };
    ask(dice.below(2) === 0 ? "symbol" : "complete", place);
    c.raw(...lines, ...asked.map((a) => a.line));
    const other = new Client(p, args);
    const opens = [...open].map(([file, text]) => JSON.stringify({ request: "open", path: p.file(file), version: p.versions.get(file), text }));
    other.raw(...opens, ...asked.map((a) => a.line));
    for (const a of asked) {
      const both = async (id: number) => {
        try {
          return [said(await c.answer(id)), said(await other.answer(id))];
        } catch (e) {
          throw new Unmet(`seed ${seed}, edit ${i}: ${a.line}\n${(e as Error).message}\n${random.text(name)}\n${done.slice(-12).join("\n")}`);
        }
      };
      let [got, want] = await both(a.id);
      // One of the two may have found a unit the other did not have yet: a unit does not say all its sources do.
      for (let more = 0; units && got !== want && more < 20; more++) {
        await Bun.sleep(100);
        const again = c.request(a.request, a.more);
        c.raw(again.line);
        other.raw(again.line);
        [got, want] = await both(again.id);
      }
      if (got !== want) throw new Unmet(`seed ${seed}, edit ${i}: the answer to ${a.line} is not that of a new process\n${got}\n${want}\n${done.slice(-12).join("\n")}`);
      if (got!.includes("diagnostics")) wrong++;
    }
    expect((await other.end()) === 0, "a new server did not end well");
    c.messages.length = 0;
    if (!units && (open.size === 0 || i % 10 === 9)) {
      for (const [file, text] of open) await write(p.file(file), text);
      const a = await c.checked(RandomProgram.root);
      const plain = (lines: string[]) => JSON.stringify(lines.map((l) => l.replaceAll("/./", "/")).sort());
      const fresh = (await p.checkedByNew(RandomProgram.root)).map((l) => JSON.stringify(JSON.parse(l)));
      expect(plain(all(a)) === plain(fresh), `seed ${seed}, edit ${i}: not what --check says\n${done.slice(-12).join("\n")}`, [a, fresh]);
    }
  }
  expect((await c.end()) === 0, "the server did not end well");
  expect(wrong > 0, "no answer had a diagnostic");
}

const SHAPES = `export interface Titled { fn title(self) -> str }
export class Shape {
    virtual fn area(self) -> i32 { return 0 }
}
export class Square : Shape {
    override fn area(self) -> i32 { return 1 }
}
export struct Tok { n: i32 }
impl Titled for Tok { fn title(self) -> str { return "tok" } }
export class Box<T> { item: T }
export fn depth(n: i32) -> i32 { return n == 0 ? 0 : depth(n - 1) }
`;
const DRAWING = `from "./shapes" import Titled, Shape, Square, Tok, Box, depth
fn total(s: *Shape, b: *Box<Tok>) -> i32 {
    local f = |k: i32| depth(k) + s.area()
    return f(1)
}
fn lonely() { }
@entry fn main() -> i32 {
    local q = Square()
    return total(&q, nil)
}
`;

/** The requests that look through a whole program: types, implementations, names and calls, with two roots. */
async function lookups(env: E2eEnv): Promise<void> {
  const other = `from "./shapes" import depth\n@entry fn main() -> i32 { return depth(3) }\n`;
  const sources = { "app/shapes.xl": SHAPES, "app/main.xl": DRAWING, "app/other.xl": other, "app/broken.xl": "fn f( {\n    x\n" };
  const p = await Program.create(env, "serve-lookup", sources, []);
  const c = new Client(p);
  const roots = [p.file("app/other.xl")];
  const ask = async (request: string, lead: string, members: object = {}, file = "app/main.xl"): Promise<Message> => {
    const text = sources[file as keyof typeof sources];
    const before = text.slice(0, text.indexOf(lead) + lead.length).split("\n");
    const q = c.request(request, { path: p.file(file), line: before.length, column: before.at(-1)!.length + 1, ...members });
    c.raw(q.line);
    return c.answer(q.id);
  };
  const names = (a: Message): string => (a.rows ?? []).map((r) => r.name).join();
  const calls = (a: Message): string =>
    (a.calls ?? []).map((x) => `${x.row.name}:${x.places.map((at) => at.line).join("+")}`).sort().join();

  let a = await ask("typeOf", "s: *Shape, ");
  expect(names(a) === "Box,Tok", "not the types behind a pointer and a generic", a);
  a = await ask("typeOf", "total(&");
  expect(names(a) === "Square", "not the type of a variable", a);
  a = await ask("implementations", "s: *", { roots });
  expect(names(a) === "Square", "not the derived class", a);
  a = await ask("implementations", "s.", { roots });
  expect(names(a) === "area", "not the override", a);
  a = await ask("implementations", "interface ", {}, "app/shapes.xl");
  expect(names(a) === "Tok", "not the implementing type", a);

  const named = async (query: string, limit?: number): Promise<Message> => {
    const q = c.request("names", { path: p.file("app/main.xl"), query, roots, limit });
    c.raw(q.line);
    return c.answer(q.id);
  };
  a = await named("tl");
  expect(names(a).startsWith("Titled") && a.more === false, "not the names with the letters", a);
  a = await named("", 2);
  expect(a.rows?.length === 2 && a.more === true, "the limit does not count", a);
  a = await named("zzz");
  expect(a.rows?.length === 0 && a.more === false, "a name that is not there", a);
  a = await named("__xlTest");
  expect(a.rows?.length === 0, "the entry a test build appends is no name of the program", a);

  a = await ask("calls", "local f = |k: i32| ", { direction: "in", roots });
  expect(calls(a) === "depth:11,main:2,total:3", "not the callers, through a closure and a second root", a);
  a = await ask("calls", "fn tot", { direction: "out" });
  expect(calls(a) === "area:3,depth:3", "not what is called", a);
  a = await ask("calls", "fn lone", { direction: "in" });
  expect(a.calls?.length === 0, "a function nobody calls has a caller", a);

  for (const request of ["typeOf", "implementations", "calls"]) {
    a = await ask(request, "    x", { direction: "out" }, "app/broken.xl");
    expect(a.error === undefined && (a.rows ?? a.calls)?.length === 0, `${request} of a file with a syntax error`, a);
    a = await ask(request, "", { line: 999, direction: "in" });
    expect(a.error === undefined && (a.rows ?? a.calls)?.length === 0, `${request} outside of the text`, a);
  }
  a = await ask("calls", "fn tot");
  expect(a.error?.code === "bad-request", "calls without a direction", a);
  expect((await c.end()) === 0, "the server did not end well");
}

interface Outlined {
  name: string;
  kind: string;
  children: Outlined[];
}

/** What an editor shows beside the text: the outline, the signature of a call and the colors of names. */
async function views(env: E2eEnv): Promise<void> {
  const { p, c, main } = await editor(env, "serve-view");
  const path = p.file("app/main.xl");
  const ask = async (request: string, members: object, ...edits: string[]): Promise<Message> => {
    const q = c.request(request, { path, ...members });
    c.raw(...edits, q.line);
    const a = await c.answer(q.id);
    expect(a.path === path && a.error === undefined, `no answer to ${request}`, a);
    return a;
  };
  const shape = (s: Outlined[]): string => s.map((e) => `${e.kind} ${e.name}${e.children.length > 0 ? `{${shape(e.children)}}` : ""}`).join();

  let a = await ask("outline", {}, c.edit("app/main.xl", `from "nowhere" import X\nstruct A { a: i32 }\nfn f( {\nfn g() { }\n`));
  expect(shape(a.symbols ?? []).startsWith("struct A{field a}") && a.version === 1, "not the outline of a broken file", a);
  a = await ask("outline", {}, c.edit("app/main.xl", ""));
  expect(a.symbols?.length === 0, "an empty file has symbols", a);

  const text = main("return scaled(part(), )");
  const before = text.slice(0, text.indexOf("part(), ") + "part(), ".length).split("\n");
  const at = { line: before.length, column: before.at(-1)!.length + 1 };
  a = await ask("signature", at, c.edit("app/main.xl", text));
  const signature = a.signatures?.[a.active ?? 0];
  const parameter = signature?.parameters[a.parameter ?? 0];
  expect(signature?.label === "fn scaled(x: i32, by: i32 = 3) -> i32" && signature.label.slice(parameter!.start, parameter!.end) === "by: i32 = 3", "not the second parameter of scaled", a);
  a = await ask("tokens", { line: at.line, endLine: at.line });
  const words = a.tokens?.map((t) => `${text.split("\n")[t[0] - 1]!.substr(t[1] - 1, t[2])}:${t[3]}`).join();
  expect(words === "scaled:function,part:function", "not the tokens of the line", a);
  a = await ask("tokens", { line: 1, endLine: 999 });
  const kinds = new Set(a.tokens?.map((t) => t[3]));
  expect(["class", "function", "variable", "parameter"].every((k) => kinds.has(k)), "kinds are missing", a);
  for (const request of ["signature", "tokens"]) {
    a = await ask(request, { line: 999, column: 999, endLine: 1000 });
    expect((a.signatures ?? a.tokens)?.length === 0, `${request} outside of the text`, a);
  }
  a = await ask("tokens", { line: 1, endLine: 9 }, c.edit("app/main.xl", "}}} ((( \u0000 x!("));
  expect(a.tokens !== undefined, "no tokens of garbage", a);
  expect((await c.end()) === 0, "the server did not end well");
}

interface Fix {
  title: string;
  edits: { file: string; line: number; column: number; endLine: number; endColumn: number; text: string }[];
}

/** The fixes of kept diagnostics are those of a new process, and applied they leave a clean program. */
async function fixes(env: E2eEnv): Promise<void> {
  const broken = `@inlin
fn narrow(a: i64) -> i32 {
    a
    local b: i32 = a
    return b
}

@entry fn main() -> i32 {
    return narrow(1)
}
`;
  const p = await Program.create(env, "serve-fix", { "app/main.xl": broken }, []);
  const c = new Client(p);
  const check = async (...edits: string[]): Promise<string[]> => {
    const q = c.check("app/main.xl");
    c.raw(...edits, q.line);
    return all(await c.answer(q.id));
  };
  const first = await check(c.edit("app/main.xl", broken));
  // A function at the end: what is kept of the others is reported again.
  const longer = `${broken}\nfn more() { }\n`;
  const second = await check(c.edit("app/main.xl", longer));
  await write(p.file("app/main.xl"), longer);
  const fresh = (await p.checkedByNew("app/main.xl")).map((l) => JSON.stringify(JSON.parse(l))).sort();
  expect(second.join() === fresh.join(), "a kept diagnostic is not that of a new process", { second, fresh });
  const found = second.flatMap((d) => (JSON.parse(d) as { fixes?: Fix[] }).fixes?.slice(0, 1) ?? []);
  expect(first.length > 0 && found.length === 3, "not the three fixes", second);
  const lines = longer.split("\n");
  const edits = found.flatMap((f) => f.edits).sort((x, y) => y.line - x.line || y.column - x.column);
  for (const e of edits) {
    const head = lines[e.line - 1]!.slice(0, e.column - 1);
    const tail = lines[e.endLine - 1]!.slice(e.endColumn - 1);
    lines.splice(e.line - 1, e.endLine - e.line + 1, ...`${head}${e.text}${tail}`.split("\n"));
  }
  const left = await check(c.edit("app/main.xl", lines.join("\n")));
  expect(left.length === 0, "the fixed program is not clean", left);
  expect((await c.end()) === 0, "the server did not end well");
}

export const serveCases = (): E2eCase[] => [talk("view", views), talk("fix", fixes), talk("lookup", lookups),talk("edit", edits), talk("random", (env) => randomEdits(env, false)), talk("random-units", (env) => randomEdits(env, true)), talk("symbol", symbols), talk("complete", completes), talk("order", orders), talk("skip", skips), talk("cancel", cancels), talk("errors", errors), talk("fill", fills), talk("two", shares)];
