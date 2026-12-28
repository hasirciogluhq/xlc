// The drop and move hints, `expand` and `ranges` of xlc --serve (docs/serve.md).
import type { E2eCase } from "../check";
import type { E2eEnv } from "../env";
import { Client, expect, type Message, Program, talk } from "./serve";

const MAIN = `from "std" import String, println

macro one(a: expr) { a + 1 }
macro two(a: expr) { one!(a) + one!(a) }

@macro fn made(input: str) -> str {
    return "fn generated() -> i32 { if true { return 1 }\\n return 2 }"
}

made!()

fn eat(s: String) { println("{}", s.asStr()) }

fn run(c: bool) {
    local a = String("a")
    local b = String("b")
    eat(b)
    if c { eat(a) }
    for i in 0..3 {
        local t = String("t")
        if i == 1 { continue }
        eat(t)
    }
}

@entry fn main() {
    run(true)
    println("{}", two!(3))
}
`;

interface Place {
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
}

interface Answer extends Message {
  hints?: { kind: string; line: number; column: number; text: string }[];
  name?: string;
  text?: string;
  ranges?: Place[][];
  remarks?: (Place & { kind: string; text: string })[];
}

async function insight(env: E2eEnv): Promise<void> {
  expect(env.std !== undefined, "no stdlib (XLANG_STD; run through `harness e2e`)");
  const p = await Program.create(env, "serve-insight", { "app/main.xl": MAIN }, []);
  const c = new Client(p, ["-M", `std=${env.std}`, "--import", "std", "-DfeatureDefaultAllocator=true"]);
  const path = p.file("app/main.xl");
  const lines = MAIN.split("\n");
  const place = (marker: string, word: string = marker): { line: number; column: number } => {
    const line = lines.findIndex((l) => l.includes(marker));
    expect(line >= 0 && lines[line]!.includes(word), `no ${word} at ${marker}`);
    return { line: line + 1, column: lines[line]!.indexOf(word) + 1 };
  };
  const ask = async (request: string, members: object): Promise<Answer> => {
    const q = c.request(request, { path, ...members });
    c.raw(q.line);
    return (await c.answer(q.id)) as Answer;
  };

  const hinted = await ask("hints", { line: place("fn run").line, endLine: place("@entry").line });
  const notes = (hinted.hints ?? []).filter((h) => h.kind === "drop" || h.kind === "move");
  const got = notes.map((h) => `${lines[h.line - 1]!.slice(0, h.column - 1).trim()}{${h.text}}`);
  const want = [
    "eat({move}",
    "if c { eat({move}",
    "if i == 1 {{drop: t}",
    "eat({move}",
    "{drop: a if not moved}",
  ];
  expect(JSON.stringify(got) === JSON.stringify(want), "the drop and move hints", got);

  const use = place("two!(3)", "two!");
  const once = await ask("expand", use);
  expect(once.name === "two!" && once.text!.includes("one!("), "one step of two!", once);
  const whole = await ask("expand", { ...use, deep: true });
  expect(whole.name === "two!" && !whole.text!.includes("one!(") && whole.text!.includes("3 + 1"), "two! to the end", whole);
  const generated = await ask("expand", place("made!()", "made"));
  expect(generated.name === "made!" && generated.text!.includes("fn generated()"), "a @macro fn", generated);
  const none = await ask("expand", place("run(true)"));
  expect(none.name === undefined && none.text === undefined, "expand with no use", none);

  const around = await ask("ranges", { places: [place("eat(b)", "b)"), { line: 9999, column: 1 }] });
  expect(around.ranges!.length === 2, "one list for each place", around);
  const texts = around.ranges![0]!.map((r) =>
    r.line === r.endLine ? lines[r.line - 1]!.slice(r.column - 1, r.endColumn - 1) : `${r.line}-${r.endLine}`,
  );
  expect(texts[0] === "b" && texts[1] === "eat(b)" && texts.at(-1)!.startsWith("1-"), "the ranges around b", texts);
  const empty = await ask("ranges", { places: [] });
  expect(empty.ranges!.length === 0, "no places", empty);
  const bad = await ask("ranges", {});
  expect((bad as { error?: { code: string } }).error?.code === "bad-request", "ranges without places", bad);

  const left = await ask("remarks", { line: place("fn run").line, endLine: place("@entry").line - 2 });
  const said = (left.remarks ?? []).map((r) => `${r.kind} ${lines[r.line - 1]!.trim()}`);
  expect(said.includes('allocation local a = String("a")') && said.some((s) => s.startsWith("drop ")), "the remarks on run", left);
  expect((left.remarks ?? []).every((r) => r.line >= place("fn run").line && r.text.length > 0), "their places", left);
  const nothing = await ask("remarks", { line: 3 });
  expect(nothing.remarks!.length === 0, "a line with no function", nothing);

  // Text that does not parse is answered too.
  c.raw(c.edit("app/main.xl", MAIN.replace("fn run(c: bool) {", "fn run(c: bool) { local = = (\n")));
  const broken = await ask("ranges", { places: [{ line: 3, column: 7 }] });
  expect(broken.ranges!.length === 1 && broken.ranges![0]!.length > 0, "ranges of a broken file", broken);
  await ask("hints", { line: 1, endLine: 40 });
  await ask("expand", { line: 3, column: 7 });
  expect((await c.end()) === 0, "the server did not end well");
}

export const serveInsightCases = (): E2eCase[] => [talk("insight", insight)];
