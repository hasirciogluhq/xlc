// The `extract` actions and "Inline the local" of xlc --serve (docs/serve.md "Actions"): each edit is applied, and a
// new process then finds nothing wrong with the program.
import { write } from "../../../lib/fs";
import type { E2eCase } from "../check";
import type { E2eEnv } from "../env";
import { Client, expect, Program, talk } from "./serve";

const MAIN = "app/main.xl";

const SOURCE = `fn add(a: i32, b: i32) -> i32 {
    return a + b
}

fn cost(a: i32) -> i32 {
    return a
}

fn cost(a: u8) -> i32 {
    return 200
}

fn narrowed(a: i64) -> i32 {
    return a as i32
}

fn main2(n: i32) -> i32 {
    local m = add(n, 1) + 2
    local total = 0
    local count = 0
    for i in 0..3 {
        total += i + m
        count++
    }
    local base = 5
    local step: i64 = 7
    local wide = m + 1
    return total + count + cost(base) + narrowed(step) + wide * 2
}

@entry fn main() -> i32 {
    return main2(1)
}
`;

interface Edit {
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
  text: string;
}

interface Action {
  title: string;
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

/** The line and column of the byte at `at` of `text`. */
function placeOf(text: string, at: number): { line: number; column: number } {
  const before = text.slice(0, at).split("\n");
  return { line: before.length, column: before.at(-1)!.length + 1 };
}

async function extract(env: E2eEnv): Promise<void> {
  const p = await Program.create(env, "serve-extract", { [MAIN]: SOURCE }, []);
  const c = new Client(p);
  c.raw(c.edit(MAIN, SOURCE));
  /** The actions with `selected` selected; an empty `end` leaves the cursor alone. */
  const offered = async (selected: string, whole = true): Promise<Action[]> => {
    const at = SOURCE.indexOf(selected);
    expect(at >= 0, `no ${selected} in the source`);
    const from = placeOf(SOURCE, at);
    const to = placeOf(SOURCE, at + selected.length);
    const end = whole ? { endLine: to.line, endColumn: to.column } : {};
    const q = c.request("actions", { path: p.file(MAIN), ...from, ...end });
    c.raw(q.line);
    return ((await c.answer(q.id)) as { actions?: Action[] }).actions ?? [];
  };
  const wanted: [selected: string, whole: boolean, title: string, after: string][] = [
    ["add(n, 1)", true, "Extract to a local", "local value = add(n, 1)\n    local m = value + 2"],
    ["total += i + m\n        count++", true, "Extract to a function", "extracted(&total, i, m, &count)"],
    ["local step: i64 = 7", false, "Inline the local", "narrowed(7 as i64)"],
    ["local base = 5", false, "Inline the local", "cost(5 as i32)"],
    ["local wide", false, "Inline the local", "(m + 1) * 2"],
  ];
  for (const [selected, whole, title, after] of wanted) {
    const found = await offered(selected, whole);
    const action = found.find((a) => a.title === title);
    expect(action !== undefined, `${title} is not offered at ${selected}`, found);
    const changed = applied(SOURCE, action!.edits);
    expect(changed.includes(after), `${title} at ${selected} does not make ${after}`, changed);
    await write(p.file(MAIN), changed);
    const now = await p.checkedByNew(MAIN);
    expect(now.length === 0, `${title} at ${selected} adds a diagnostic`, [now, changed]);
    await write(p.file(MAIN), SOURCE);
  }
  // A `return` leaves the function, and the literal of an overload has a type of its own in a local.
  const refused: [selected: string, title: string][] = [
    ["return a + b", "Extract to a function"],
    ["5", "Extract to a local"],
  ];
  for (const [selected, title] of refused) {
    const found = await offered(selected);
    expect(found.every((a) => a.title !== title), `${title} is offered at ${selected}`, found);
  }
  expect((await c.end()) === 0, "the server did not end");
}

export function serveExtractCases(): E2eCase[] {
  return [talk("extract", extract)];
}
