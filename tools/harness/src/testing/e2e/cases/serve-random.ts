// A program made of pieces that change at random, for the case `serve-random`: an answer of a server that has seen
// every edit so far has to be that of a new process on the same texts. Every piece has a few forms: some are
// wrong by themselves, others only beside a certain form of a piece in another file.

/** The pieces of each file, each with its forms; the first ones together make a clean program. */
const PIECES: Record<string, string[][]> = {
  "lib/mem.xl": [
    ["// what a program needs to allocate", ""],
    ["register(alloc) fn alloc(size: usize, align: usize) -> *void { return nil }", "register(alloc) fn alloc(size: usize, align: usize) -> *void { return 16 as *void }"],
    ["register(free) fn free(p: *void) { }", "register(free) fn free(p: *void) {\n    local x = p\n}"],
    ["register(unwind) fn unwinder(op: i32, snapshot: *usize, message: *u8) { }"],
    ["register(panic) fn stop(msg: *u8) -> never { while true { } }", "register(panic) fn stop(msg: *u8) -> never {\n    local m = msg\n    while true { }\n}"],
    ["", "register(argsFromC) fn toArgs(n: i32) -> i32 { return n }", "register fn helper(n: i32) -> i32 { return n }", "register fn helper(n: i32) -> i64 { return n as i64 }"],
  ],
  "lib/index.xl": [
    ['import "./mem"'],
    ['export { twice, Bag, Show, showAll } from "./gen"', 'export { twice, Bag, Show } from "./gen"', 'export * from "./gen"'],
    ['export { pick, twoOf } from "./macros"', 'export { pick } from "./macros"'],
    ['export { SIZE, LIMIT, count } from "./numbers"', 'export { SIZE, LIMIT } from "./numbers"'],
    ['export { Item, Choice, freeItem, keepItem, peek, chain } from "./item"', 'export * from "./item"'],
  ],
  "lib/numbers.xl": [
    ["export const SIZE: usize = 4", "export const SIZE: usize = 2", "export const SIZE: usize = count(2)", "export const SIZE: i32 = 4"],
    ["export const LIMIT: i32 = 10", "export const LIMIT: i32 = 10 / (SIZE as i32 - 7)", "export const LIMIT: i64 = 10"],
    [
      "export fn count(n: usize) -> usize {\n    return n + 1\n}",
      "export fn count(n: usize) -> usize {\n    return inner(n) + 2\n}",
      "export fn count(n: usize) -> usize {\n    while true { }\n    return n\n}",
      "export fn count(n: i32) -> usize {\n    return n as usize\n}",
    ],
    ["fn inner(n: usize) -> usize {\n    return n * 2\n}", "fn inner(n: usize) -> usize {\n    return n * 3\n}", ""],
  ],
  "lib/gen.xl": [
    [
      "export fn twice<T>(x: T) -> T {\n    return x + x\n}",
      "export fn twice<T>(x: T) -> T {\n    local y = x\n    return y + x\n}",
      "export fn twice<T>(x: T) -> T {\n    x\n    return x\n}",
      "export fn twice<T>(x: T) -> i32 {\n    return 1\n}",
      "export fn twice<T>(x: T) -> T {\n    return missing(x)\n}",
    ],
    [
      "export class Bag<T> {\n    v: T\n    n: i32\n    fn init(self, v: T) {\n        self.v = v\n        self.n = 1\n    }\n    fn get(self) -> *T { return &self.v }\n    fn odd(self) -> bool { return self.v == nil }\n}",
      "export class Bag<T> {\n    v: T\n    n: i32\n    fn init(self, v: T) {\n        self.v = v\n    }\n    fn get(self) -> *T { return &self.v }\n    fn odd(self) -> bool { return self.n == 1 }\n}",
      "export class Bag<T> {\n    v: T\n    n: i64\n    fn init(self, v: T) {\n        self.v = v\n        self.n = 2\n    }\n    fn get(self) -> T { return self.v }\n}",
    ],
    ["export interface Show {\n    fn show(self) -> i32\n}", "export interface Show {\n    fn show(self) -> i32\n    fn more(self) -> i32\n}", "export interface Show {\n    fn show(self) -> i64\n}"],
    ["impl Show for i32 {\n    fn show(self) -> i32 { return *self }\n}", "impl Show for i32 {\n    fn show(self) -> i32 {\n        local r = *self\n        return r\n    }\n}", ""],
    ["export fn showAll<S: Show>(a: S, b: S) -> i32 {\n    return a.show() + b.show()\n}", "export fn showAll<S>(a: S, b: S) -> i32 {\n    return a.show() - b.show()\n}"],
  ],
  "lib/macros.xl": [
    [
      "export macro pick(a: expr, b: expr) { a + b }",
      "export macro pick(a: expr, b: expr) { b - a }",
      "export macro pick(a: expr) { a }",
      "export macro pick(a: expr, b: expr) { a + noSuchName }",
      "macro pick(a: expr, b: expr) { a + b }",
    ],
    ['@macro export fn twoOf(input: str) -> str {\n    return "2"\n}', '@macro export fn twoOf(input: str) -> str {\n    return "(1 + 1"\n}', '@macro export fn twoOf(input: str) -> str {\n    return other()\n}', "export fn twoOf(input: str) -> str {\n    return input\n}"],
    ['fn other() -> str { return "3" }', 'fn other() -> str { return "nothing()" }'],
    [
      '@attribute export fn tagged(decl: str) -> str {\n    return "export fn tag() -> i32 { return 1 }\\n"\n}',
      '@attribute export fn tagged(decl: str) -> str {\n    return "export fn tag() -> i32 { return true }\\n"\n}',
      '@attribute export fn tagged(decl: str) -> str {\n    return ""\n}',
    ],
  ],
  "lib/item.xl": [
    ["export class Item {\n    v: i32\n    next: *Item\n    fn init(self, v: i32) {\n        self.v = v\n        self.next = nil\n    }\n}", "export class Item {\n    v: i32\n    next: *Item\n    fn init(self, v: i32) {\n        self.v = v\n        self.next = nil\n    }\n    fn drop(self) { }\n}", "export class Item {\n    v: i64\n    next: *Item\n    fn init(self, v: i64) {\n        self.v = v\n        self.next = nil\n    }\n}"],
    ["export enum Choice {\n    None\n    One(Item)\n    Two(i32)\n}", "export enum Choice {\n    None\n    One(Item)\n}", "export enum Choice {\n    None\n    Two(i64)\n    One(Item)\n}"],
    ["global kept: *Item = nil", "global kept: *Item"],
    // What a caller may do afterwards depends on the body: the summaries of src/analysis.
    ["export fn freeItem(p: *Item) {\n    delete p\n}", "export fn freeItem(p: *Item) {\n    if p.v > 0 { delete p }\n}", "export fn freeItem(p: *Item) {\n    kept = p\n}", "export fn freeItem(p: *Item) {\n    chain(p, 3)\n}", "export fn freeItem(p: *Item) { }"],
    ["export fn keepItem(p: *Item) -> *Item {\n    return p\n}", "export fn keepItem(p: *Item) -> *Item {\n    kept = p\n    return nil\n}", "export fn keepItem(p: *Item) -> *Item {\n    return p.next\n}"],
    ["export fn peek(p: *Item) -> i32 {\n    return p.v as i32\n}", "export fn peek(p: *Item) -> i32 {\n    p.v = 3\n    return 0\n}"],
    // A cycle of calls through another module.
    ['export fn chain(p: *Item, n: i32) {\n    if n > 0 { back(p, n - 1) }\n}', "export fn chain(p: *Item, n: i32) {\n    if n > 0 {\n        back(p, n - 1)\n    } else {\n        delete p\n    }\n}", "export fn chain(p: *Item, n: i32) { }"],
    ['from "./loop" import back'],
  ],
  "lib/loop.xl": [
    ['from "./item" import Item, chain'],
    ["export fn back(p: *Item, n: i32) {\n    chain(p, n)\n}", "export fn back(p: *Item, n: i32) {\n    if n > 0 {\n        chain(p, n)\n    } else {\n        delete p\n    }\n}", "export fn back(p: *Item, n: i32) {\n    delete p\n}", "export fn back(p: *Item, n: i32) { }"],
  ],
  "app/a.xl": [
    ['from "lib" import twice, Bag, SIZE, showAll, Show', 'from "lib" import twice, Bag, SIZE, Show', 'import * from "lib"', 'from "lib" import *'],
    ["export struct Point {\n    x: i32\n    y: i32\n}", "export struct Point {\n    x: i32\n    y: i64\n}", "@repr(c) export struct Point {\n    y: i32\n    x: i32\n}"],
    ["impl Show for Point {\n    fn show(self) -> i32 { return self.x }\n}", "impl Show for Point {\n    fn show(self) -> i32 { return missing }\n}", "", "impl Show for Point {\n    fn show(self) -> i64 { return 1 }\n}"],
    ["export fn sum() -> i32 {\n    local a: [i32; SIZE] = [1; SIZE]\n    return twice(a[3])\n}", "export fn sum() -> i32 {\n    local a: [i32; SIZE] = [1; SIZE]\n    return twice(a[1])\n}", "export fn sum() -> i32 {\n    return twice(true) ? 1 : 2\n}", "export fn sum() -> i64 {\n    return twice(2 as i64)\n}"],
    ["export fn bagged(p: *Point) -> i32 {\n    local b = Bag<i32>(p.x)\n    return *b.get()\n}", "export fn bagged(p: *Point) -> i32 {\n    local b = Bag<*Point>(p)\n    return b.odd() ? b.n : 3\n}", "export fn bagged(p: *Point) -> i32 {\n    local b = Bag<i32>(p.x)\n    if b.odd() { return 1 }\n    return *b.get()\n}"],
    ["export fn shown(p: Point) -> i32 {\n    return showAll(p, p)\n}", "export fn shown(p: Point) -> i32 {\n    return showAll(p.x, 2)\n}", "export fn shown(p: Point) -> i32 {\n    return showAll(true, false)\n}"],
  ],
  "app/b.xl": [
    ['from "lib" import Item, Choice, freeItem, keepItem, peek', 'from "lib" import Item, Choice, freeItem, peek\nfrom "lib" import keepItem as keepItem'],
    ["export fn useItem() -> i32 {\n    local p = new Item(1)\n    local v = peek(p)\n    freeItem(p)\n    return v\n}", "export fn useItem() -> i32 {\n    local p = new Item(1)\n    freeItem(p)\n    return peek(p)\n}", "export fn useItem() -> i32 {\n    local p = new Item(1)\n    freeItem(p)\n    delete p\n    return 0\n}", "export fn useItem() -> i32 {\n    local p = new Item(1)\n    return peek(p)\n}"],
    ["export fn address() -> i32 {\n    local i = Item(2)\n    return peek(keepItem(&i))\n}", "export fn address() -> *Item {\n    local i = Item(2)\n    return keepItem(&i)\n}"],
    [
      "export fn choose(c: *Choice) -> i32 {\n    switch *c {\n        case Choice.One(i) { return peek(&i) }\n        default { return 0 }\n    }\n}",
      "export fn choose(c: *Choice) -> i32 {\n    switch *c {\n        case Choice.None { return 1 }\n        case Choice.One(i) { return peek(&i) }\n        case Choice.Two(n) { return n }\n    }\n}",
      "export fn choose(c: *Choice) -> i32 {\n    switch *c {\n        case Choice.One(i) {\n            clear(c)\n            return peek(&i)\n        }\n        default { return 0 }\n    }\n}",
    ],
    ["fn clear(c: *Choice) {\n    *c = Choice.None\n}", "fn clear(c: *Choice) { }", "fn clear(c: *Choice) {\n    clearLater(c)\n}"],
    ['from "./c" import clearLater'],
  ],
  "app/c.xl": [
    ['from "lib" import pick, twoOf, LIMIT, Choice', 'from "lib" import pick, LIMIT, Choice'],
    ["export fn picked(a: i32) -> i32 {\n    return pick!(a, LIMIT)\n}", "export fn picked(a: i32) -> i32 {\n    return pick!(a)\n}", "export fn picked(a: i32) -> i32 {\n    return a\n}"],
    ["export fn two() -> i32 {\n    return twoOf!(a b)\n}", "export fn two() -> i32 {\n    return 2\n}"],
    ["export fn clearLater(c: *Choice) {\n    *c = Choice.None\n}", "export fn clearLater(c: *Choice) { }"],
    ["#if arch == \"x86_64\"\nexport fn mode() -> i32 { return 1 }\n#else\nexport fn mode() -> i32 { return 0 }\n#endif", "#if arch == \"x86_64\"\nexport fn mode() -> i32 { return 1 }\n#else\nexport fn mode() -> i64 { return 0 }\n#endif", "#if arch == \"x86_64\"\nexport fn mode() -> i32 { return 1 }\n#endif", "#if os == \"none\"\n#error \"no\"\n#endif\nexport fn mode() -> i32 { return 2 }", "#if arch == \"x86_64\"\nexport fn mode() -> i32 { return 0 }"],
    ["", "declare fn outside(n: i32) -> i32", "export(c) fn outside(n: i32) -> i32 { return n }", "@entry fn second() -> i32 { return 0 }"],
  ],
  "app/d/index.xl": [
    ["export fn far() -> i32 {\n    local n = 1\n    return n\n}", "export fn far() -> i32 {\n    local n: i32\n    return n\n}", "export fn far() -> i32 {\n    local p: *i32 = nil\n    return *p\n}", "export fn far() {\n}"],
    ["", "declare fn outside(n: i32) -> i32", '@allow(W0772)\nexport fn quiet() -> i32 {\n    local n: i32\n    return n\n}', "impl Late for i32 {\n    fn late(self) -> i32 { return 1 }\n}\nexport interface Late {\n    fn late(self) -> i32\n}"],
  ],
  // What a `switch` lends of a value stays right only while nothing it calls changes the value: a question about the
  // bodies of the whole program.
  "lib/word.xl": [
    [
      "export class Name {\n    n: i32\n    fn init(self, n: i32) { self.n = n }\n    fn drop(self) { }\n}",
      "export class Name {\n    n: i32\n    fn init(self, n: i32) { self.n = n }\n    fn drop(self) {\n        self.n = 0\n    }\n}",
      "export class Name {\n    m: i32\n    n: i32\n    fn init(self, n: i32) {\n        self.m = 0\n        self.n = n\n    }\n    fn drop(self) { }\n}",
    ],
    ["export enum Word {\n    Empty\n    Say(Name)\n}", "export enum Word {\n    Say(Name)\n    Empty\n}"],
    ["export struct Held {\n    n: i32\n}", "export struct Held {\n    n: i32\n    w: Word\n}"],
    ["export fn measure(n: *Name) -> i32 {\n    return n.n\n}", "export fn measure(n: *Name) -> i32 {\n    local x = n.n\n    return x + 1\n}", "export fn measure(n: *Name) -> i32 {\n    n.n = 1\n    return 2\n}"],
    ["export fn touch(w: *Word) { }", "export fn touch(w: *Word) {\n    *w = Word.Empty\n}", "export fn touch(w: *Word) {\n    local x = 1\n}"],
    ["export fn hold(h: *Held) { }", "export fn hold(h: *Held) {\n    *h = Held { n: 1 }\n}"],
  ],
  "app/act.xl": [
    ['from "../lib/word" import Word, touch'],
    [
      "export class Actor {\n    fn init(self) { }\n    virtual fn act(self, w: *Word) { }\n}",
      "export class Actor {\n    fn init(self) { }\n    virtual fn act(self, w: *Word) {\n        touch(w)\n    }\n}",
    ],
    ["export interface Act {\n    fn go(self, w: *Word)\n}"],
    ["global hook: fn(*Word) = quiet", "global hook: fn(*Word) = loud"],
    ["fn quiet(w: *Word) { }", "fn quiet(w: *Word) {\n    local n = 2\n}"],
    ["fn loud(w: *Word) {\n    touch(w)\n}", "fn loud(w: *Word) {\n    *w = Word.Empty\n}"],
    ["export fn call(w: *Word) {\n    hook(w)\n}", "export fn call(w: *Word) { }", "export fn call(w: *Word) {\n    touch(w)\n}"],
  ],
  // Nobody but the root imports it, and its class and its impl count for the others all the same.
  "app/aside.xl": [
    ['from "../lib/word" import Word, touch\nfrom "./act" import Actor, Act'],
    [
      "class Quiet : Actor {\n    fn init(self) { }\n    override fn act(self, w: *Word) { }\n}",
      "class Quiet : Actor {\n    fn init(self) { }\n    override fn act(self, w: *Word) {\n        *w = Word.Empty\n    }\n}",
      "class Quiet : Actor {\n    fn init(self) { }\n    fn drop(self) { }\n}",
    ],
    ["impl Act for i32 {\n    fn go(self, w: *Word) { }\n}", "impl Act for i32 {\n    fn go(self, w: *Word) {\n        touch(w)\n    }\n}", ""],
    ["impl Act for i64 {\n    fn go(self, w: *Word) { }\n}", ""],
    ["export fn step(n: i32) -> i32 {\n    return n + 1\n}", "export fn step(n: i32) -> i32 {\n    local unset: i32\n    return n\n}", "export fn step(n: i32) -> i32 {\n    return n\n    return 2\n}"],
  ],
  "app/say.xl": [
    ['from "../lib/word" import Word, Name, Held, measure, touch, hold\nfrom "./act" import Actor, Act, call'],
    [
      "export fn say(w: *Word) -> i32 {\n    switch *w {\n        case Word.Say(n) {\n            touch(w)\n            return measure(&n)\n        }\n        default { return 0 }\n    }\n}",
      "export fn say(w: *Word) -> i32 {\n    switch *w {\n        case Word.Say(n) { return measure(&n) }\n        default { return 0 }\n    }\n}",
      "export fn say(w: *Word) -> i32 {\n    switch *w {\n        case Word.Say(n) {\n            call(w)\n            return measure(&n)\n        }\n        default { return 0 }\n    }\n}",
    ],
    [
      "export fn told(w: *Word, a: *Actor) -> i32 {\n    switch *w {\n        case Word.Say(n) {\n            a.act(w)\n            return measure(&n)\n        }\n        default { return 0 }\n    }\n}",
      "export fn told(w: *Word, a: *Actor) -> i32 {\n    a.act(w)\n    return 1\n}",
    ],
    [
      "export fn gone(w: *Word, a: Act) -> i32 {\n    switch *w {\n        case Word.Say(n) {\n            a.go(w)\n            return measure(&n)\n        }\n        default { return 0 }\n    }\n}",
      "export fn gone(w: *Word, a: Act) -> i32 {\n    a.go(w)\n    return 1\n}",
    ],
    [
      "export fn held(w: *Word, h: *Held) -> i32 {\n    switch *w {\n        case Word.Say(n) {\n            hold(h)\n            return measure(&n)\n        }\n        default { return 0 }\n    }\n}",
      "export fn held(w: *Word, h: *Held) -> i32 { return 1 }",
    ],
  ],
  // Bodies that are right in every form, and some that get a warning.
  "app/easy.xl": [
    ['from "./aside" import step'],
    ["export fn first(n: i32) -> i32 {\n    return step(n)\n}", "export fn first(n: i32) -> i32 {\n    local m = step(n)\n    return m * 2\n}", "export fn first(n: i32) -> i32 {\n    return n > 0 ? second(n - 1) : 0\n}"],
    ["export fn second(n: i32) -> i32 {\n    return 3\n}", "export fn second(n: i32) -> i32 {\n    return first(n)\n}", "export fn second(n: i32) -> i32 {\n    return 3\n    return 4\n}"],
  ],
  "app/main.xl": [
    ['from "./say" import say, told, gone, held\nfrom "./aside" import step\nfrom "./easy" import first', 'from "./say" import say\nfrom "./easy" import first', 'from "./say" import say'],
    ['from "./a" import Point, sum, bagged, shown', 'from "./a" import Point, sum, bagged'],
    ['from "./b" import useItem, address, choose', "// b"],
    ['from "./c" import picked, two, mode', "// c", 'from "./c" import *'],
    ['from "./d" import far', 'from "./d" import far\nfrom "./gone" import far as farther', "// d"],
    ["fn all() -> i32 {\n    local p = Point { x: 1, y: 2 }\n    return sum() + bagged(&p) + shown(p)\n}", "fn all() -> i32 {\n    return sum()\n}", "fn all() -> i32 {\n    local p = Point { x: 1 }\n    return p.x + far()\n}"],
    ["fn rest() -> i32 {\n    return useItem() + picked(1) + two() + mode() + far()\n}", "fn rest() -> i32 {\n    return 0\n}", "fn rest() -> i32 {\n    return outside(1)\n}"],
    ["@entry fn main() -> i32 {\n    return all() + rest()\n}", "@entry fn main() -> i32 {\n    all() + rest()\n    return 0\n}"],
  ],
};

/** What a slip of the hand leaves in a text. */
const SLIPS = ["(", "}", "\"", " = ", "fn ", ".", "/*", "\n", " x ", "#endif\n", "@"];

export type Files = Map<string, string | undefined>;

/** Numbers that are the same for the same seed (mulberry32). */
export class Dice {
  #state: number;
  constructor(seed: number) {
    this.#state = seed >>> 0;
  }
  below(n: number): number {
    this.#state = (this.#state + 0x6d2b79f5) >>> 0;
    let t = this.#state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) % n;
  }
  one<T>(list: readonly T[]): T {
    return list[this.below(list.length)]!;
  }
}

/** The program between two edits. */
export class RandomProgram {
  static readonly root = "app/main.xl";
  static readonly names = Object.keys(PIECES);
  readonly #forms = new Map<string, number[]>();
  readonly #gone = new Set<string>();
  /** A slip of the hand that is not taken back yet: where, and what. */
  readonly #slips = new Map<string, { at: number; text: string }>();
  readonly #lines = new Map<string, number>();

  constructor(readonly dice: Dice) {
    for (const [name, pieces] of Object.entries(PIECES)) this.#forms.set(name, pieces.map(() => 0));
  }

  /** The text of `name`; undefined when it is deleted. */
  text(name: string): string | undefined {
    if (this.#gone.has(name)) return undefined;
    const forms = this.#forms.get(name)!;
    const text = "\n".repeat(this.#lines.get(name) ?? 0) + PIECES[name]!.map((p, i) => `${p[forms[i]!]}\n`).join("\n");
    const slip = this.#slips.get(name);
    if (!slip) return text;
    const at = slip.at % text.length;
    return text.slice(0, at) + slip.text + text.slice(at);
  }

  /** Changes one thing; returns the file it is in and says what it was. */
  edit(): { name: string; what: string } {
    // Most programs an editor sees are nearly right, and only a right one is checked to the end and kept.
    const away = this.#away();
    if (away.length > this.dice.below(4)) {
      const { name, back } = this.dice.one(away);
      back();
      return { name, what: "put right" };
    }
    const name = this.dice.one(RandomProgram.names);
    if (this.#gone.delete(name)) return { name, what: "restored" };
    if (this.#slips.delete(name)) return { name, what: "slip taken back" };
    const kind = this.dice.below(20);
    if (kind === 0 && name !== RandomProgram.root) {
      this.#gone.add(name);
      return { name, what: "deleted" };
    }
    if (kind === 1) {
      const slip = { at: this.dice.below(1 << 20), text: this.dice.one(SLIPS) };
      this.#slips.set(name, slip);
      return { name, what: `slip ${JSON.stringify(slip.text)}` };
    }
    if (kind === 2) {
      this.#lines.set(name, this.dice.below(3));
      return { name, what: "lines moved" };
    }
    const forms = this.#forms.get(name)!;
    const piece = this.dice.below(forms.length);
    forms[piece] = this.dice.below(PIECES[name]![piece]!.length);
    return { name, what: `piece ${piece} form ${forms[piece]}` };
  }

  /** What is not as in the clean program, each with the way back. */
  #away(): { name: string; back: () => void }[] {
    const out: { name: string; back: () => void }[] = [];
    for (const name of this.#gone) out.push({ name, back: () => this.#gone.delete(name) });
    for (const name of this.#slips.keys()) out.push({ name, back: () => this.#slips.delete(name) });
    for (const [name, forms] of this.#forms) {
      forms.forEach((form, piece) => {
        if (form !== 0) out.push({ name, back: () => void (forms[piece] = 0) });
      });
    }
    return out;
  }
}
