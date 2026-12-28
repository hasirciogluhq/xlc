// The `actions` of xlc --serve (docs/serve.md "Actions") and the snippets of its completion: each edit is applied,
// and a new process then finds nothing wrong with the program.
import { write } from "../../../lib/fs";
import type { E2eCase } from "../check";
import type { E2eEnv } from "../env";
import { Client, expect, Program, talk } from "./serve";

const MAIN = "app/main.xl";

const SOURCE = `export enum Color {
    Red,
    Green,
}

export enum Shape {
    Dot,
    Round(u64),
}

export struct Point {
    x: i32
    y: i32
}

export interface Named {
    fn size(self, scale: i32) -> i32
    fn reset(self)
}

impl Named for Point {
}

fn colors(c: Color, s: Shape) -> i32 {
    switch c {
        case Color.Green { }
    }
    switch s {
        case Shape.Dot { return 1 }
    }
    return 0
}

fn make(n: i32, c: bool) -> i32 {
    local p = Point { x: 1 }
    local v = n + p.x
    local add: fn(i32) -> i32 = |a| a + 1
    local r = 0
    r = c ? n : 0
    if c {
        r = add(1)
    } else {
        r = n
    }
    if r == 1 || r == 2 {
        r = 3
    } else if r == 4 {
        r = 5
    }
    return c ? r : v
}

@entry fn main() -> i32 {
    return colors(Color.Red, Shape.Dot) + make(1, true)
}
`;

interface Edit {
  file: string;
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
  text: string;
}

interface Action {
  title: string;
  kind: string;
  edits: Edit[];
}

/** `text`, which is ASCII, with the edits in it. */
function applied(text: string, edits: Edit[]): string {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === "\n") starts.push(i + 1);
  const offset = (line: number, column: number): number => starts[line - 1]! + column - 1;
  const last = [...edits].sort((a, b) => offset(b.line, b.column) - offset(a.line, a.column));
  return last.reduce((out, e) => out.slice(0, offset(e.line, e.column)) + e.text + out.slice(offset(e.endLine, e.endColumn)), text);
}

/** The place of the first `marker` in `text`, `skip` bytes into it. */
function place(text: string, marker: string, skip = 0): { line: number; column: number } {
  const at = text.indexOf(marker);
  expect(at >= 0, `no ${marker} in the source`);
  const before = text.slice(0, at + skip).split("\n");
  return { line: before.length, column: before.at(-1)!.length + 1 };
}

const codes = (lines: string[]): string[] => lines.map((l) => (JSON.parse(l) as { code: string }).code).sort();

/** The codes of `after` that `before` does not have as often. */
function added(before: string[], after: string[]): string[] {
  const left = [...before];
  return after.filter((code) => {
    const at = left.indexOf(code);
    if (at < 0) return true;
    left.splice(at, 1);
    return false;
  });
}

async function actions(env: E2eEnv): Promise<void> {
  const p = await Program.create(env, "serve-actions", { [MAIN]: SOURCE }, []);
  const c = new Client(p);
  const before = codes(await p.checkedByNew(MAIN));
  c.raw(c.edit(MAIN, SOURCE));
  const offered = async (marker: string, skip = 0, end: object = {}): Promise<Action[]> => {
    const q = c.request("actions", { path: p.file(MAIN), ...place(SOURCE, marker, skip), ...end });
    c.raw(q.line);
    const a = (await c.answer(q.id)) as { actions?: Action[] };
    expect(a.actions !== undefined, `no answer at ${marker}`, a);
    return a.actions!;
  };
  const wanted: [marker: string, title: string, after: string][] = [
    ["impl Named", "Add the missing methods", "fn size(self, scale: i32) -> i32 { return 0 }"],
    ["switch c", "Add the missing cases", "case Color.Red { }"],
    ["switch s", "Add the missing cases", "case Shape.Round(value) { }"],
    ["x: 1 }", "Add the missing fields", "Point { x: 1, y: 0 }"],
    ["local v", "Write the type of the local", "local v: i32 = n + p.x"],
    ["|a|", "Write the types of the closure parameters", "|a: i32| a + 1"],
    ["r = c ? n", "Turn `? :` into `if`", "if c {\n        r = n\n    } else {\n        r = 0\n    }"],
    ["if c {", "Turn `if` into `? :`", "r = c ? add(1) : n"],
    ["if r == 1", "Turn the `if` chain into a `switch`", "switch r {\n        case 1, 2 {"],
    ["return c ?", "Turn `? :` into `if`", "if c {\n        return r\n    }\n    return v"],
  ];
  for (const [marker, title, after] of wanted) {
    const found = await offered(marker);
    const action = found.find((a) => a.title === title);
    expect(action !== undefined, `${title} is not offered at ${marker}`, found);
    const changed = applied(SOURCE, action!.edits);
    expect(changed.includes(after), `${title} at ${marker} does not make ${after}`, action);
    await write(p.file(MAIN), changed);
    const now = codes(await p.checkedByNew(MAIN));
    expect(added(before, now).length === 0, `${title} at ${marker} adds a diagnostic`, [before, now, action]);
    await write(p.file(MAIN), SOURCE);
  }
  expect((await offered("@entry")).length === 0, "an action where nothing can change");
  const past = c.request("actions", { path: p.file(MAIN), line: 9999, column: 9999 });
  c.raw(past.line);
  expect(((await c.answer(past.id)) as { actions?: Action[] }).actions?.length === 0, "an action outside of the text");
  // A file that does not parse gets none: no edit is certain there.
  c.raw(c.edit(MAIN, `${SOURCE}fn (`));
  expect((await offered("switch c")).length === 0, "an action in a file with syntax errors");
  expect((await c.end()) === 0, "the server did not end");
}

async function snippets(env: E2eEnv): Promise<void> {
  const p = await Program.create(env, "serve-snippets", { [MAIN]: SOURCE }, []);
  const c = new Client(p);
  const head = "fn pick(b: bool, n: i32) -> i32 {\n";
  const tail = "\n    return n\n}\n\n@entry fn main() { }\n";
  const wanted: [typed: string, names: string][] = [
    ["b.", "else if while"],
    ["n.", "for return switch"],
    ["n.sw", "for return switch"],
    ["local x = b.", ""],
  ];
  for (const [typed, names] of wanted) {
    const text = `${head}    ${typed}${tail}`;
    const q = c.request("complete", { path: p.file(MAIN), line: 2, column: typed.length + 5 });
    c.raw(c.edit(MAIN, text), q.line);
    const a = (await c.answer(q.id)) as { rows?: { kind: string; name: string; edits?: Edit[] }[] };
    const rows = (a.rows ?? []).filter((r) => r.kind === "snippet");
    expect(rows.map((r) => r.name).sort().join(" ") === names, `the snippets behind ${typed}`, rows);
    for (const row of rows) {
      await write(p.file(MAIN), applied(text, row.edits!));
      const wrong = await p.checkedByNew(MAIN);
      expect(wrong.length === 0, `${row.name} behind ${typed} does not compile`, [row, wrong]);
    }
  }
  expect((await c.end()) === 0, "the server did not end");
}

/** The methods of an interface come with the imports their headers need. */
async function imported(env: E2eEnv): Promise<void> {
  const lib = "export struct Key {\n    id: i32\n}\n\nexport struct Plain {\n    n: i32\n}\n\n" +
    "export interface Store {\n    fn put(self, key: Key) -> Key\n}\n";
  const text = 'from "./lib" import Store, Plain\n\nimpl Store for Plain {\n}\n\n@entry fn main() { }\n';
  const p = await Program.create(env, "serve-imported", { [MAIN]: text, "app/lib.xl": lib }, []);
  const c = new Client(p);
  const q = c.request("actions", { path: p.file(MAIN), line: 3, column: 3 });
  c.raw(c.edit(MAIN, text), q.line);
  const found = ((await c.answer(q.id)) as { actions?: Action[] }).actions ?? [];
  expect(found.length === 1, "one action on the impl", found);
  await write(p.file(MAIN), applied(text, found[0]!.edits));
  const wrong = await p.checkedByNew(MAIN);
  expect(wrong.length === 0, "the methods and imports do not compile", [found, wrong]);
  expect((await c.end()) === 0, "the server did not end");
}

export function serveActionCases(): E2eCase[] {
  return [talk("actions", actions), talk("snippets", snippets), talk("imported", imported)];
}
