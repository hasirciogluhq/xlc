// xlc --serve (docs/serve.md): the process an editor talks to, driven over its stdin and stdout. Every
// server names a shared root below the directory of its case, so the cache of the user is never touched.
import { chmod } from "node:fs/promises";
import { basename, join } from "pathe";
import { readText, write } from "../../../lib/fs";
import { bad, type E2eCase, ok, single, type Verdict } from "../check";
import type { E2eEnv } from "../env";
import { filesBelow } from "./cache";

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

interface Message {
  id?: number | string | null;
  ok?: boolean;
  path?: string;
  version?: number;
  files?: FileReport[];
  cancelled?: boolean;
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

function expect(yes: boolean, why: string, got?: unknown): void {
  if (!yes) throw new Unmet(got === undefined ? why : `${why}\n${JSON.stringify(got)}`);
}

/** The sources on disk, and the texts and versions the editor has. */
class Program {
  readonly versions = new Map<Name, number>();

  private constructor(
    readonly env: E2eEnv,
    readonly dir: string,
  ) {}

  static async create(env: E2eEnv, name: string): Promise<Program> {
    const p = new Program(env, await env.dir(name));
    for (const [file, text] of Object.entries(SOURCES)) {
      await env.dir(join(name, file, ".."));
      await write(p.file(file as Name), text);
    }
    return p;
  }

  get shared(): string {
    return join(this.dir, "shared");
  }

  file(name: Name): string {
    return join(this.dir, name);
  }

  get roots(): string[] {
    return ["-M", `pkg=${join(this.dir, "pkg")}`, "-M", `dep=${join(this.dir, "dep")}`];
  }

  /** The diagnostics of `xlc --check` of `name` with `text` in it, one JSON text each. */
  async fresh(name: Name, text: string): Promise<string[]> {
    const other = join(this.dir, "text.xl");
    await write(other, text);
    const r = await this.env.build([this.file(name), "--check", "--diag-format", "json", "--overlay", `${this.file(name)}=${other}`, ...this.roots]);
    return r.output.split("\n").filter((l) => l.startsWith("{"));
  }
}

/** The editor's side of one server. */
class Client {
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
  edit(name: Name, text: string): string {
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

  check(name: Name): { id: number; line: string } {
    return this.request("check", { path: this.program.file(name) });
  }

  /** The first message that `fits`, once it is there. */
  async until(what: string, fits: (m: Message) => boolean): Promise<Message> {
    const end = Date.now() + ANSWER_MS;
    for (;;) {
      const m = this.messages.find(fits);
      if (m) return m;
      if (Date.now() > end || this.#process.exitCode !== null) throw new Unmet(`no ${what}\n${JSON.stringify(this.messages)}\n${this.#process.exitCode} ${await this.#stderrNow()}`);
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
const talk = (id: string, body: (env: E2eEnv) => Promise<void>): E2eCase =>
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
  const full = (m: Message) => m.stage === "units" && m.percent === 100;
  await Promise.all(
    two.map(async (c) => {
      const a = await c.checked("app/main.xl");
      expect(all(a).length === 0, "a server sees an error", a);
      // The other one may have filled the root before this one looked.
      const again = await c.checked("app/main.xl");
      if (c.messages.some((m) => m.event === "progress")) await c.until("end of the filling", full);
      expect(all(again).length === 0, "a server sees an error", again);
    }),
  );
  for (const c of two) expect((await c.end()) === 0, "a server did not end well");
  const third = new Client(p);
  await third.checked("app/main.xl");
  await third.checked("app/main.xl");
  expect((await third.end()) === 0 && !third.messages.some((m) => m.event), "the root was not full", third.messages);
}

export const serveCases = (): E2eCase[] => [talk("edit", edits), talk("cancel", cancels), talk("errors", errors), talk("fill", fills), talk("two", shares)];
