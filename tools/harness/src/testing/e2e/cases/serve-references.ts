// The `references` and `rename` of xlc --serve (docs/serve.md), over programs of two roots.
import { readFileSync } from "node:fs";
import { join } from "pathe";
import { write } from "../../../lib/fs";
import type { E2eCase } from "../check";
import { type E2eEnv, runProgram } from "../env";
import { Client, expect, type Message, Program, talk } from "./serve";

const SOURCES: Record<string, string> = {
  "app/main.xl": `from "std" import println
from "./geo" import Point, area, Shape, Square, twice as double, Color, Animal, Dog, Stack, shout

macro say(shown: expr) { println("{}", shown) }

struct Other {
    x: i32
}

fn pick<T>(value: T) -> T {
    local kept: T = value
    return kept
}

fn over(v: i32) -> i32 { return v }
fn over(v: str) -> i32 { return v.len as i32 }

@entry fn main() {
    local p = Point { x: 1, y: 2 }
    local q = Other { x: 9 }
    local total = area(p) + double(p.x) + q.x
    {
        local total = 5
        println("{}", total)
    }
    total += p.y
    local sq = Square { side: 3 }
    local s: Shape = &sq
    println("{} {} {}", total, s.size(), sq.size())
    local add = |a: i32| a + total
    println("{}", add(pick(total)))
    switch Color.Red(7) {
        case Color.Red(n) { println("{}", n) }
        case Color.Blue { }
    }
    println("{} {}", over(1), over("ab"))
    say!(total + p.x)
    local d = new Dog()
    defer delete d
    println("{} {}", d.sound(), (d as *Animal).sound())
    local stack = Stack<i32>()
    stack.put(shout(sq.side))
    println("{}", stack.depth())
}

#if os == "none"
fn elsewhere(v: Point) -> i32 { return area(v) }
#endif
`,
  "app/geo.xl": `from "std" import Vec

export struct Point {
    x: i32
    y: i32
}

export interface Shape {
    fn size(self) -> i32
}

export struct Square {
    side: i32
}

impl Shape for Square {
    fn size(self) -> i32 { return self.side * self.side }
}

export enum Color {
    Red(i32),
    Blue,
}

export class Animal {
    fn init(self) { }
    virtual fn sound(self) -> str { return "..." }
}

export class Dog : Animal {
    fn init(self) { super.init() }
    override fn sound(self) -> str { return "woof" }
}

export class Stack<T> {
    items: Vec<T>
    fn init(self) { }
    fn put(self, v: T) { self.items.push(v) }
    fn depth(self) -> usize { return self.items.length() }
}

export fn area(p: Point) -> i32 { return p.x * p.y }

export fn twice(v: i32) -> i32 { return v + v }

export { loud as shout } from "./loud"
`,
  "app/loud.xl": `export fn loud(v: i32) -> i32 { return v * 10 }
@test fn loudIsTenTimes() { if loud(1) != 10 { panic("loud") } }
`,
  "app/other.xl": `from "std" import println
from "./geo" import Dog

@entry fn main() {
    local d = new Dog()
    defer delete d
    println("{}", d.sound())
}
`,
  // Code that functions generate, a second \`Square\`, a type parameter named like an import, a class invariant.
  // The attribute functions of the unit corpus: `@getters` makes `get_<field>`.
  "app/attr_lib.xl": readFileSync(join(import.meta.dir, "../../../../../../test/unit/attr_lib.xl"), "utf8"),
  "app/gen.xl": `from "std" import println
from "./geo" import Point, Square as Plane
from "./attr_lib" import getters

@getters struct Got {
    taken: i32
    left: i32
}

@macro fn echo(input: str) -> str {
    return input
}

@macro fn fixed(input: str) -> str {
    return "fn made() -> i32 { return helper() }"
}

macro twice(name: ident) {
    fn name(v: i32) -> i32 { return v + v }
}

fn helper() -> i32 { return 3 }

fn written() -> str { return "fn reached() -> i32 { return deep() }" }

@macro fn indirect(input: str) -> str {
    return written()
}

fn deep() -> i32 { return 1 }
indirect!()

echo!(fn seven() -> i32 { return 7 })
twice!(doubled)
fixed!()

struct Square {
    width: i32
}

struct Pair {
    a: i32
}

class Holder<Point> {
    value: Point
    fn init(self, value: Point) { self.value = value }
    static fn size() -> usize { return sizeOf(Point) }
}

class Account {
    balance: i64
    invariant self.balance >= 0
    fn init(self) { self.balance = 1 }
}

@entry fn main() {
    local first = Pair { a: 1 }
    first.a = 2
    local q = Square { width: 4 }
    local far = Plane { side: 5 }
    local p = Point { x: 6, y: 0 }
    local held = Holder<i32>(8)
    local account = Account()
    println("{} {} {} {}", seven(), doubled(echo!(first.a)), made(), q.width + far.side + p.x)
    println("{} {} {}", held.value, Holder<i64>.size(), account.balance)
    local got = Got { taken: 1, left: 2 }
    println("{} {}", get_taken(&got), got.left)
}
`,
};

interface Place {
  file: string;
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
  declaration?: boolean;
  write?: boolean;
  text?: string;
}

interface Answer extends Message {
  places?: Place[];
  edits?: Place[];
  refused?: string;
  name?: string;
}

/** The `nth` whole word `word` of the line of `file` that holds `marker`. */
function at(file: string, marker: string, word: string, nth = 1): { line: number; column: number } {
  const lines = SOURCES[file]!.split("\n");
  const line = lines.findIndex((l) => l.includes(marker));
  const found = [...lines[line]!.matchAll(new RegExp(`(?<![A-Za-z0-9_])${word}(?![A-Za-z0-9_])`, "g"))][nth - 1];
  expect(line >= 0 && found !== undefined, `no ${word} at ${marker}`);
  return { line: line + 1, column: found!.index! + 1 };
}

/** The options that give a program the stdlib. */
function stdlib(env: E2eEnv): string[] {
  expect(env.std !== undefined, "no stdlib (XLANG_STD; run through `harness e2e`)");
  return ["-M", `std=${env.std}`, "--import", "std", "-DfeatureDefaultAllocator=true"];
}

class Editor {
  private constructor(
    readonly p: Program,
    readonly c: Client,
  ) {}

  static async open(env: E2eEnv, name: string): Promise<Editor> {
    const p = await Program.create(env, name, SOURCES, []);
    return new Editor(p, new Client(p, stdlib(env)));
  }

  async ask(request: "references" | "rename", file: string, place: object, more: object = {}): Promise<Answer> {
    const q = this.c.request(request, { path: this.p.file(file), ...place, ...more });
    this.c.raw(q.line);
    return (await this.c.answer(q.id)) as Answer;
  }

  /** `file:line:column`, and `D` for a declaration and `W` for a write. */
  brief(places: Place[] | undefined): string[] {
    return (places ?? []).map((x) => `${x.file.slice(x.file.lastIndexOf("/") + 1)}:${x.line}:${x.column}${x.declaration ? "D" : ""}${x.write ? "W" : ""}`);
  }

  /** The places of the words, each `[file, marker, word, nth, flags]`, in the form of `brief`. */
  want(...words: [string, string, string, number?, string?][]): string[] {
    return words.map(([file, marker, word, nth, flags]) => {
      const x = at(file, marker, word, nth ?? 1);
      return `${file.slice(4)}:${x.line}:${x.column}${flags ?? ""}`;
    });
  }
}

const same = (a: string[], b: string[]): boolean => [...a].sort().join(" ") === [...b].sort().join(" ");

async function references(env: E2eEnv): Promise<void> {
  const e = await Editor.open(env, "serve-references");
  const main = "app/main.xl";
  const geo = "app/geo.xl";
  const ask = async (file: string, marker: string, word: string, nth: number, more: object = {}): Promise<string[]> => {
    const a = await e.ask("references", file, at(file, marker, word, nth), more);
    expect(a.places !== undefined, `no places for ${word} at ${marker}`, a);
    return e.brief(a.places);
  };
  const is = async (file: string, marker: string, word: string, nth: number, want: string[], more: object = {}): Promise<void> => {
    const got = await ask(file, marker, word, nth, more);
    expect(same(got, want), `the references of ${word} at ${marker}`, { got, want });
  };
  // Shadowing: the outer `total`, with its write and its use in a closure and in a macro argument.
  await is(main, "local total = area", "total", 1, e.want([main, "local total = area", "total", 1, "DW"], [main, "total += p.y", "total", 1, "W"],
    [main, "s.size()", "total"], [main, "local add", "total"], [main, "add(pick", "total"], [main, "say!(", "total"]));
  await is(main, "local total = 5", "total", 1, e.want([main, "local total = 5", "total", 1, "DW"], [main, 'println("{}", total)', "total"]));
  // A field is not that of another type with the same name.
  await is(main, "local q = Other", "x", 1, e.want([main, "    x: i32", "x", 1, "D"], [main, "local q = Other", "x", 1, "W"], [main, "local total = area", "x", 2]));
  await is(main, "over(1)", "over", 1, e.want([main, "fn over(v: i32)", "over", 1, "D"], [main, "over(1)", "over"]));
  await is(main, "case Color.Red(n)", "n", 1, e.want([main, "case Color.Red(n)", "n", 1, "DW"], [main, "case Color.Red(n)", "n", 2]));
  await is(main, "fn pick<T>", "T", 1, e.want([main, "fn pick<T>", "T", 1, "D"], [main, "fn pick<T>", "T", 2], [main, "fn pick<T>", "T", 3], [main, "local kept: T", "T"]));
  // An `as` name and a re-export name what they are another name of.
  await is(main, "double(p.x)", "double", 1, e.want([geo, "export fn twice", "twice", 1, "D"], [main, 'from "./geo"', "twice"], [main, 'from "./geo"', "double"],
    [main, "double(p.x)", "double"]));
  // The calls of the tests that a test build appends have no place in the text.
  await is("app/loud.xl", "@test", "loudIsTenTimes", 1, e.want(["app/loud.xl", "@test", "loudIsTenTimes", 1, "D"]));
  await is(main, "shout(sq.side)", "shout", 1, e.want(["app/loud.xl", "fn loud", "loud", 1, "D"], ["app/loud.xl", "@test", "loud"], [geo, "export { loud", "loud"], [geo, "export { loud", "shout"],
    [main, 'from "./geo"', "shout"], [main, "shout(sq.side)", "shout"]));
  // A virtual method with its overrides and calls, in the programs of two roots.
  await is(geo, "virtual fn sound", "sound", 1, e.want([geo, "virtual fn sound", "sound", 1, "D"], [geo, "override fn sound", "sound", 1, "D"],
    [main, "d.sound()", "sound", 1], [main, "d.sound()", "sound", 2], ["app/other.xl", "d.sound()", "sound"]),
    { roots: [e.p.file(main), e.p.file("app/other.xl"), e.p.file(main)] });
  await is(main, "stack.put", "put", 1, e.want([geo, "fn put", "put", 1, "D"], [main, "stack.put", "put"]));
  const gen = "app/gen.xl";
  // What a function generates has no place in the text: the word of the argument it comes from stands for it.
  await is(gen, "seven(), doubled", "seven", 1, e.want([gen, "echo!(fn seven", "seven", 1, "D"], [gen, "seven(), doubled", "seven"]));
  await is(gen, "echo!(fn seven", "seven", 1, e.want([gen, "echo!(fn seven", "seven", 1, "D"], [gen, "seven(), doubled", "seven"]));
  await is(gen, "seven(), doubled", "doubled", 1, e.want([gen, "twice!(doubled)", "doubled", 1, "D"], [gen, "seven(), doubled", "doubled"]));
  await is(gen, "seven(), doubled", "made", 1, e.want([gen, "seven(), doubled", "made"]));
  // A type parameter hides the import of its name, in a static method too.
  await is(gen, "sizeOf(Point)", "Point", 1, e.want([gen, "class Holder", "Point", 1, "D"], [gen, "value: Point", "Point"],
    [gen, "fn init(self, value", "Point"], [gen, "sizeOf(Point)", "Point"]));
  await is(gen, "invariant self", "balance", 1, e.want([gen, "balance: i64", "balance", 1, "D"], [gen, "invariant self", "balance"],
    [gen, "fn init(self) { self.balance", "balance", 1, "W"], [gen, "account.balance", "balance"]));
  for (const [marker, word] of [["@entry fn main", "fn"], ["local total = 5", "5"]] as const) await is(main, marker, word, 1, []);
  // A file with a syntax error answers with what there is.
  const broken = SOURCES[main]!.replace("fn over(v: i32)", "fn broken( { }\nfn over(v: i32)");
  e.c.raw(e.c.edit(main, broken));
  const a = await e.ask("references", main, { line: 1, column: 20 });
  expect(a.places !== undefined && a.places.length > 0, "no places in a broken file", a);
  expect((await e.c.end()) === 0, "the server did not end well");
}

/** The texts of the files with `edits` in them. */
function applied(p: Program, edits: Place[]): Record<string, string> {
  const texts = { ...SOURCES };
  for (const [name, text] of Object.entries(SOURCES)) {
    const lines = text.split("\n");
    const own = edits.filter((x) => x.file === p.file(name)).sort((a, b) => b.line - a.line || b.column - a.column);
    for (const x of own) {
      const line = lines[x.line - 1]!;
      lines[x.line - 1] = line.slice(0, x.column - 1) + x.text! + line.slice(x.endColumn - 1);
    }
    texts[name] = lines.join("\n");
  }
  return texts;
}

async function renames(env: E2eEnv): Promise<void> {
  const e = await Editor.open(env, "serve-rename");
  const main = "app/main.xl";
  const geo = "app/geo.xl";
  const gen = "app/gen.xl";
  const roots = [e.p.file(main), e.p.file("app/other.xl"), e.p.file(gen)];

  const refused = async (marker: string, word: string, newName: string | undefined, why: string, file = main): Promise<void> => {
    const a = await e.ask("rename", file, at(file, marker, word), newName === undefined ? {} : { newName });
    expect(a.refused?.includes(why) === true && a.edits === undefined, `rename ${word} to ${newName} is not refused for ${why}`, a);
  };
  // What generated code writes itself cannot be renamed.
  await refused("seven(), doubled", "made", "built", "writes `made` itself", gen);
  await refused("fn helper", "helper", "aid", "writes `helper` itself", gen);
  await refused("fn deep", "deep", "low", "no word of its argument gives", gen);
  // `get_taken` would become another name, and it is used; `get_left` is not.
  await refused("    taken: i32", "taken", "held", "makes `get_taken` out of `taken`", gen);
  await refused("@entry fn main", "fn", "x", "no name here");
  await refused("local total = 5", "5", undefined, "no name here");
  await refused('println("{}", total)', "println", "say2", "stdlib");
  await refused("local total = 5", "total", "local", "no identifier");
  await refused("local total = 5", "total", "a b", "no identifier");
  await refused("local q = Other", "q", "p", "would then name");
  await refused("case Color.Red(n)", "n", "area", "declared already");
  await refused("local add", "a", "total", "would then name");
  await refused("local q = Other", "x", "x2 y", "no identifier");
  await refused("over(1)", "over", "pick", "declared already");
  await refused('println("{}", stack', "depth", "put", "has a member");
  // `area` is used where the compiler does not look: another system.
  await refused("local total = area", "area", "surface", "cannot say");

  const word = await e.ask("rename", main, at(main, "double(p.x)", "double"));
  expect(word.name === "double" && word.refused === undefined, "no name to rename", word);

  const exe = join(e.p.dir, `before${env.exe}`);
  const build = async (out: string, file: string): Promise<string> => {
    const b = await env.build([e.p.file(file), ...stdlib(env), "-o", out]);
    expect(b.code === 0, `${file} does not compile`, b.output);
    const r = await runProgram([out]);
    expect(r.code === 0, `${file} exits with ${r.code}`, r.output);
    return r.output;
  };
  const before = [await build(exe, main), await build(exe, "app/other.xl"), await build(exe, gen)];

  // Each rename is of the sources as they are on disk; all of them together give one program.
  const all: Place[] = [];
  const asks: [string, string, string, number, string][] = [
    [main, "local total = area", "total", 1, "sum"],
    [main, "local total = 5", "total", 1, "inner"],
    [main, "local p = Point", "p", 1, "point"],
    [main, "local q = Other", "x", 1, "wide"],
    [geo, "virtual fn sound", "sound", 1, "noise"],
    [main, "double(p.x)", "double", 1, "twofold"],
    [main, "case Color.Red(n)", "n", 1, "number"],
    [main, "fn pick<T>", "T", 1, "Item"],
    [main, "stack.put", "put", 1, "add2"],
    [geo, "side: i32", "side", 1, "edge"],
    [geo, "export struct Point", "Point", 1, "Spot"],
    [gen, "seven(), doubled", "seven", 1, "eight"],
    [gen, "twice!(doubled)", "doubled", 1, "both"],
    // `Plane`, another struct of the name `Square`, has a `side`: that is no clash.
    [gen, "width: i32", "width", 1, "side"],
    [gen, "class Holder", "Point", 1, "Element"],
    [gen, "balance: i64", "balance", 1, "funds"],
    [gen, "    left: i32", "left", 1, "kept"],
    // The field `a` behind a `.` cannot name the local.
    [gen, "local first", "first", 1, "a"],
  ];
  for (const [file, marker, name, nth, newName] of asks) {
    const a = await e.ask("rename", file, at(file, marker, name, nth), { newName, roots });
    // `Point` is also used by the code of another system.
    if (name === "Point" && file === geo) {
      expect(a.refused?.includes("cannot say") === true, "the use in excluded code did not refuse the rename", a);
      continue;
    }
    expect(a.edits !== undefined && a.edits.length > 0, `no edits for ${name}`, a);
    all.push(...a.edits!);
  }
  const edited = applied(e.p, all);
  for (const [name, text] of Object.entries(edited)) await write(e.p.file(name), text);
  expect(edited[geo]!.includes("edge: i32") && edited[geo]!.includes("self.edge * self.edge") && edited[main]!.includes("Square { edge: 3 }"), "the field edits", edited);
  const after = [await build(exe, main), await build(exe, "app/other.xl"), await build(exe, gen)];
  expect(before.join("\n--\n") === after.join("\n--\n"), "the renamed program prints something else", { before, after });
  expect((await e.c.end()) === 0, "the server did not end well");
}

export const serveReferenceCases = (): E2eCase[] => [talk("references", references), talk("rename", renames)];
