// Makes a random program that the compiler must accept: every name is declared, every type fits, and
// no value is used after it moved. The state of each owned variable is followed along the paths, as
// the compiler does, so a moved one may still be assigned again.
import type { Arm, Expr, Fn, Param, Place, Program, Stmt } from "./ir";
import { Rng } from "./rng";
import { BOOL, type Enum, fieldsOf, I32, type Int, INTS, optionOf, owned, type Rec, resultOf, same, show, successOf, TOK, type Ty, zeroable } from "./types";

/** `lent`: a name of a part of another value; it is read, not moved and not assigned. */
type Kind = "own" | "ref" | "lent" | "fixed";
const enum State { Here, Maybe, Moved }
interface Var {
  name: string;
  ty: Ty;
  kind: Kind;
  state: State;
  /** A closure, a reference or a deferred statement reads it later: it stays. */
  pinned: boolean;
  /** Something views a part of it: it is not written. */
  frozen: boolean;
  /** The loops around its declaration, and the closures. */
  loops: number;
  level: number;
  /** The `try` bodies around its declaration. */
  tries: number;
}
interface Clo {
  name: string;
  ty?: Ty;
}
interface Fun extends Fn {
  /** How much it may print and run, so that calls do not multiply. */
  cost: number;
}
/** What an expression may do where it stands. */
interface At {
  depth: number;
  /** The place gives the type: a variant of a generic enum may stand here. */
  typed: boolean;
}

/** Bugs of the compiler that are reported and not fixed yet: no program has one. Remove a line with its fix. */
const KNOWN = {
  /** `[x]` drops `x` twice. */
  arrayMoves: true,
  /** `local x: T` whose first value comes through a pointer, a closure or a field is never dropped. */
  noValue: true,
  /** `x = x` leaves `x` moved for the checker (E0780). */
  selfAssign: true,
  /** `a ? (b ? Option.None : x) : y`: the inner branch has no expected type (E0756). */
  nestedCond: true,
  /** `try { return } catch { use(x) }`: `x` counts as moved in the `catch` (E0780). */
  tryReturn: true,
  /** `try { switch e { case E.V(x) { defer look(&x) } } }`: `x` counts as moved in the `defer` (E0780). */
  tryDefer: true,
};

const NO: At = { depth: 0, typed: false };

export function generate(seed: number): Program {
  return new Gen(new Rng(seed)).program();
}

class Gen {
  recs: Rec[] = [];
  enums: Enum[] = [];
  boxes: Rec[] = [];
  funs: Fun[] = [];
  types: Ty[] = [];
  scopes: { vars: Var[]; closures: Clo[] }[] = [];
  names = 0;
  labels: { name?: string; loop: number; exits: Map<Var, State>[] }[] = [];
  loops = 0;
  level = 0;
  fuel = 0;
  cost = 0;
  /** The result type of the function or closure being made. */
  ret?: Ty;
  /** The variant enum a `?` may leave with, or undefined where there can be none. */
  fails?: Ty;
  /** The statement being made is followed by one that leaves the loop, so an outer value may move. */
  leaving = false;
  /** How many loops go on around the one it leaves: a value declared outside one of them stays. */
  leftLoops = 0;
  /** How many loops go on around the innermost `try`: a panic it catches leads back into them. */
  tryLoops = 0;

  constructor(readonly r: Rng) {}

  name(prefix = "v"): string {
    return `${prefix}${++this.names}`;
  }

  // Types.

  program(): Program {
    this.declareTypes();
    const count = 2 + this.r.below(4);
    for (let i = 0; i < count; i++) this.funs.push(this.fun(i));
    const main: Stmt[][] = [];
    for (let i = 0; i < 3; i++) {
      this.start(undefined);
      this.fuel = 10 + this.r.below(16);
      main.push(this.body([], 8));
    }
    return { recs: this.recs, enums: this.enums, fns: this.funs.map(({ cost: _, ...f }) => f), main };
  }

  /** A type out of the ones made so far. */
  part(plain = 35): Ty {
    if (this.r.chance(plain)) return this.r.chance(70) ? I32 : this.r.chance(20) ? BOOL : this.r.pick(INTS);
    if (this.r.chance(45) || this.types.length === 0) return TOK;
    return this.r.pick(this.types);
  }

  declareTypes(): void {
    const { r } = this;
    const small = (t: Ty): boolean => this.size(t) <= 6;
    const add = (t: Ty) => {
      if (small(t)) this.types.push(t);
    };
    const n = 3 + r.below(5);
    for (let i = 1; i <= n; i++) {
      const parts = (lo: number, hi: number, plain = 40): Ty[] =>
        Array.from({ length: lo + r.below(hi - lo + 1) }, () => this.part(plain)).map((t) => (small(t) ? t : TOK));
      r.weighted<() => void>([
        [3, () => {
          const s: Rec = { k: "rec", name: `S${i}`, isClass: false, fields: parts(1, 3).map((ty, k) => ({ name: `f${k}`, ty })) };
          this.recs.push(s);
          add(s);
        }],
        [3, () => {
          const bases = this.recs.filter((x) => x.isClass && this.size(x) <= 4);
          const base = bases.length > 0 && r.chance(60) ? r.pick(bases) : undefined;
          const c: Rec = { k: "rec", name: `C${i}`, isClass: true, base, fields: parts(1, 2).map((ty, k) => ({ name: `g${i}${k}`, ty })) };
          this.recs.push(c);
          add(c);
        }],
        [3, () => {
          const e: Enum = { k: "enum", name: `E${i}`, variants: Array.from({ length: 2 + r.below(3) }, (_, k) => ({ name: `V${k}`, tys: k === 0 ? parts(1, 2, 20) : parts(0, 3, 30) })) };
          this.enums.push(e);
          add(e);
        }],
        [2, () => add(optionOf(this.part(20)))],
        [2, () => add(resultOf(this.part(20)))],
        [1, () => add({ k: "tuple", tys: parts(2, 3) })],
        [1, () => add({ k: "array", elem: this.part(25), n: 1 + r.below(3) })],
        [1, () => add({ k: "vec", elem: this.part(15) })],
        [1, () => {
          const arg = this.part(20);
          add({ k: "rec", name: `Box<${show(arg)}>`, isClass: false, fields: [{ name: "v", ty: arg }, { name: "k", ty: I32 }], generic: { decl: "Box", arg } });
        }],
      ])();
    }
    if (!this.types.some((t) => successOf(t))) this.types.push(optionOf(TOK));
  }

  /** How many objects a value holds, about. */
  size(t: Ty): number {
    switch (t.k) {
      case "int":
      case "bool": return 0.3;
      case "tok": return 1;
      case "rec": return fieldsOf(t).reduce((n, f) => n + this.size(f.ty), 0);
      case "enum": return Math.max(...t.variants.map((v) => v.tys.reduce((n, x) => n + this.size(x), 0)));
      case "tuple": return t.tys.reduce((n, x) => n + this.size(x), 0);
      case "array": return t.n * this.size(t.elem);
      case "vec": return 2 * this.size(t.elem);
    }
  }

  // Functions.

  start(ret: Ty | undefined): void {
    this.scopes = [];
    this.labels = [];
    this.tries = [];
    this.loops = this.level = this.cost = 0;
    this.inTry = this.leaving = this.inCond = this.noVecs = false;
    this.ret = ret;
    this.fails = ret && successOf(ret) ? ret : undefined;
  }

  fun(i: number): Fun {
    const { r } = this;
    const params: Param[] = Array.from({ length: r.below(4) }, () => {
      const ty = this.part(40);
      return { name: this.name("p"), ty, ref: ty.k !== "int" && ty.k !== "bool" ? r.chance(45) : r.chance(10) };
    });
    const first = params[0];
    const method = !!first?.ref && first.ty.k === "rec" && !first.ty.generic && r.chance(60);
    const ret = r.chance(80) ? (r.chance(35) ? r.pick(this.types.filter((t) => successOf(t))) : this.part(30)) : undefined;
    this.start(ret);
    this.fuel = 6 + r.below(14);
    const body = this.body(params.map((p) => this.variable(p.name, p.ty, p.ref ? "ref" : "own")), 7);
    return { name: `fn${i}`, params, ret, method, body, cost: this.cost + 1 };
  }

  /** The statements of a function or closure, its last one a `return` when it has a result. */
  body(vars: Var[], most: number): Stmt[] {
    return this.scoped(() => {
      this.scopes.at(-1)!.vars.push(...vars);
      const out = this.stmts(1 + this.r.below(most));
      if (this.ret && !ends(out)) out.push({ op: "return", e: this.value(this.ret, { depth: 3, typed: true }) });
      return out;
    });
  }

  variable(name: string, ty: Ty, kind: Kind): Var {
    return { name, ty, kind, state: State.Here, pinned: false, frozen: false, loops: this.loops, level: this.level, tries: this.tries.length };
  }

  scoped<T>(f: () => T): T {
    this.scopes.push({ vars: [], closures: [] });
    const out = f();
    this.scopes.pop();
    return out;
  }

  declare(name: string, ty: Ty, kind: Kind = "own"): Var {
    const v = this.variable(name, ty, kind);
    this.scopes.at(-1)!.vars.push(v);
    return v;
  }

  get vars(): Var[] {
    return this.scopes.flatMap((s) => s.vars);
  }

  // The states of the variables along the paths.

  save(): Map<Var, State> {
    return new Map(this.vars.map((v) => [v, v.state]));
  }
  restore(m: Map<Var, State>): void {
    for (const [v, s] of m) v.state = s;
  }
  /** The state after any one of several paths. */
  join(paths: Map<Var, State>[]): void {
    const [first, ...rest] = paths;
    if (!first) return;
    for (const [v, s] of first) v.state = rest.every((m) => (m.get(v) ?? s) === s) ? s : State.Maybe;
  }
  /** Runs each branch from the same state and joins those that go on. */
  branches(fs: (() => Stmt[])[], skip = false): Stmt[][] {
    const before = this.save();
    const ways: Map<Var, State>[] = skip ? [before] : [];
    const out = fs.map((f) => {
      this.restore(before);
      const body = f();
      if (!ends(body)) ways.push(this.save());
      return body;
    });
    if (ways.length > 0) this.join(ways);
    return out;
  }

  // Places and moves.

  readable(v: Var): boolean {
    return v.state === State.Here;
  }
  movable(v: Var): boolean {
    return v.kind === "own" && v.state === State.Here && !v.pinned && v.level === this.level && (v.loops === this.loops || (this.leaving && v.loops >= Math.max(this.leftLoops, this.tryLoops)));
  }
  /** A variable that may be assigned as a whole. */
  assignable(v: Var): boolean {
    if ((v.kind !== "own" && v.kind !== "ref") || v.frozen) return false;
    // The drop of the old value may panic, so the `catch` finds the variable moved.
    if (owned(v.ty) && v.tries < this.tries.length && (v.kind === "ref" || v.pinned || v.loops < this.loops || v.level < this.level)) return false;
    if (v.state !== State.Here) return v.kind === "own" && v.level === this.level && v.loops === this.loops;
    return true;
  }

  use(v: Var): Place {
    return { op: "var", name: v.name, ty: v.ty, ref: v.kind === "ref" };
  }

  /** The places of a type that can be read: variables and their parts. */
  places(want: (t: Ty) => boolean, write = false): Place[] {
    const out: Place[] = [];
    const walk = (p: Place, depth: number): void => {
      if (want(p.ty)) out.push(p);
      if (depth === 0) return;
      const t = p.ty;
      if (t.k === "tok") walk({ op: "field", of: p, name: "n", ty: I32 }, 0);
      else if (t.k === "rec") for (const f of fieldsOf(t)) walk({ op: "field", of: p, name: f.name, ty: f.ty }, depth - 1);
      else if (t.k === "tuple") t.tys.forEach((ty, i) => walk({ op: "item", of: p, i, ty }, depth - 1));
      else if (t.k === "array") walk({ op: "index", of: p, at: this.int(this.r.below(t.n)), ty: t.elem }, depth - 1);
    };
    for (const v of this.vars) {
      if (!this.readable(v)) continue;
      if (write && (v.kind === "lent" || v.kind === "fixed" || v.frozen)) continue;
      walk(this.use(v), 3);
    }
    return out;
  }

  int(n: number, ty: Ty = I32, bare = false): Expr {
    return { op: "int", v: String(n), ty, bare };
  }

  /** A place for the expression being made, noted as read by its statement. */
  read(from: readonly Place[]): Place {
    const p = this.r.pick(from);
    this.seen.add(rootOf(p));
    return p;
  }
  /** The variables the statement read so far, and how many `?` operands are being made. */
  seen = new Set<string>();
  hoisted = 0;
  /** The operand of a `?`. It runs before the operands in front of it, so it moves nothing they read. */
  attempt(ty: Ty, options: Ty[], depth: number): Expr {
    this.hoisted++;
    const a = this.value(this.r.pick(options), { depth, typed: false });
    this.hoisted--;
    return { op: "try", a, ty };
  }

  // Expressions.

  /** Adds what a call prints to the cost of the function; false when it is too much. */
  spend(n: number): boolean {
    const total = n * 2 ** Math.min(this.loops, 3);
    if (this.cost + total > 130) return false;
    this.cost += total;
    return true;
  }

  value(ty: Ty, at: At): Expr {
    if (ty.k === "int") return this.number(ty, at.depth);
    if (ty.k === "bool") return this.condition(at.depth);
    const down: At = { depth: at.depth - 1, typed: false };
    const { r } = this;
    if (!owned(ty) && r.chance(40)) {
      const from = this.places((t) => same(t, ty));
      if (from.length > 0) return this.read(from);
    }
    const options: [number, () => Expr | undefined][] = [[4, () => this.make(ty, at)]];
    const movable = this.vars.filter((v) => same(v.ty, ty) && owned(ty) && this.movable(v) && !(this.hoisted > 0 && this.seen.has(v.name)));
    if (movable.length > 0) {
      options.push([9, () => {
        const v = r.pick(movable);
        v.state = State.Moved;
        return this.use(v);
      }]);
    }
    if (at.depth > 0) {
      const funs = this.funs.filter((f) => f.ret && same(f.ret, ty));
      if (funs.length > 0) options.push([5, () => this.call(r.pick(funs), down.depth)]);
      const closures = this.scopes.flatMap((s) => s.closures).filter((c) => c.ty && same(c.ty, ty));
      if (closures.length > 0) options.push([6, () => this.callClosure(r.pick(closures), down.depth)]);
      options.push([1, () => ({ op: "same", a: this.value(ty, down), ty })]);
      options.push([1, () => ({ op: "pick", c: this.condition(1), a: this.value(ty, down), b: this.value(ty, down), ty })]);
      options.push([2, () => this.either(ty, at)]);
      const optional = this.types.filter((t) => successOf(t) && same(successOf(t)!, ty));
      if (optional.length > 0) options.push([1, () => ({ op: "unwrapOr", a: this.value(r.pick(optional), down), b: this.value(ty, down), ty })]);
      const failing = this.failing(ty);
      if (failing.length > 0) options.push([4, () => this.attempt(ty, failing, down.depth)]);
      if (this.level === 0) options.push([1, () => this.lambda(ty, down.depth)]);
    }
    return r.weighted(options)() ?? this.make(ty, at);
  }

  /** The types whose `?` gives `ty` in this function. */
  failing(ty: Ty): Ty[] {
    const { fails } = this;
    if (fails?.k !== "enum") return [];
    return this.types.filter((t) => t.k === "enum" && t.std === fails.std && same(successOf(t)!, ty));
  }

  /** `c ? a : b`; each branch may move, and no `?` stands in one, as the order of the others is not fixed. */
  either(ty: Ty, at: At): Expr {
    const c = this.condition(1);
    const { fails } = this;
    this.fails = undefined;
    const before = this.save();
    const typed = at.typed && !this.inCond;
    const { inCond } = this;
    this.inCond = KNOWN.nestedCond;
    const a = this.value(ty, { depth: at.depth - 1, typed });
    const one = this.save();
    this.restore(before);
    const b = this.value(ty, { depth: at.depth - 1, typed });
    this.inCond = inCond;
    this.join([one, this.save()]);
    this.fails = fails;
    return { op: "cond", c, a, b, ty };
  }

  inCond = false;

  /** Builds a value out of its parts. */
  make(ty: Ty, at: At): Expr {
    const { r } = this;
    const down: At = { depth: at.depth - 1, typed: true };
    switch (ty.k) {
      case "int":
      case "bool": return this.value(ty, at);
      case "tok":
        this.spend(2);
        return { op: "tok", n: this.number(I32, at.depth > 1 ? 1 : 0), ty };
      case "rec": {
        const fields = fieldsOf(ty);
        let order = fields.map((_, i) => i);
        if (!ty.isClass) {
          if (r.chance(30)) order = order.map((i) => [r.next(), i] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
          if (r.chance(8)) {
            const gone = r.pick(order);
            if (zeroable(fields[gone]!.ty) && order.length > 1) order = order.filter((i) => i !== gone);
          }
        }
        return { op: "rec", args: order.map((i) => this.value(fields[i]!.ty, down)), order, ty };
      }
      case "tuple": return { op: "tuple", args: ty.tys.map((t) => this.value(t, { depth: down.depth, typed: at.typed })), ty };
      case "array": {
        const args = Array.from({ length: ty.n }, () => this.value(ty.elem, { depth: down.depth, typed: at.typed && !KNOWN.arrayMoves }));
        return { op: "array", args: KNOWN.arrayMoves && owned(ty) ? args.map((a) => this.behindCall(a)) : args, ty };
      }
      case "enum": {
        if (ty.std && !at.typed) return this.viaHelper(ty, at);
        const i = at.depth <= 0 ? this.smallest(ty) : r.below(ty.variants.length);
        return { op: "variant", i, args: ty.variants[i]!.tys.map((t) => this.value(t, down)), ty };
      }
      case "vec": return { op: "vec", ty };
    }
  }

  /** A bare variable, or a choice of one, inside a call. */
  behindCall(e: Expr): Expr {
    return e.op === "var" || e.op === "cond" ? { op: "same", a: e, ty: e.ty } : e;
  }

  smallest(ty: Enum): number {
    const sizes = ty.variants.map((v) => v.tys.reduce((n, t) => n + this.size(t), 0));
    return this.r.chance(50) ? 0 : sizes.indexOf(Math.min(...sizes));
  }

  /** A variant of a generic enum where nothing gives its type: a function that returns it. */
  viaHelper(ty: Enum, at: At): Expr {
    const name = `new${this.types.findIndex((t) => same(t, ty))}`;
    if (!this.funs.some((f) => f.name === name)) {
      const params = ty.variants.flatMap((v) => v.tys.map((t) => ({ name: this.name("p"), ty: t, ref: false })));
      const c: Param = { name: this.name("p"), ty: BOOL, ref: false };
      const variant = (i: number, from: Param[]): Stmt => ({
        op: "return",
        e: { op: "variant", i, ty, args: ty.variants[i]!.tys.map((t, k): Expr => ({ op: "var", name: from[k]!.name, ty: t, ref: false })) },
      });
      const body: Stmt[] = [
        { op: "if", c: { op: "var", name: c.name, ty: BOOL, ref: false }, then: [variant(0, params)] },
        variant(1, params.slice(1)),
      ];
      this.funs.push({ name, params: [c, ...params], ret: ty, method: false, body, cost: 2 });
    }
    return this.call(this.funs.find((f) => f.name === name)!, Math.max(at.depth - 1, 0)) ?? { op: "variant", i: 0, args: [], ty };
  }

  call(f: Fun, depth: number): Expr | undefined {
    if (!f.name.startsWith("new") && !this.spend(f.cost)) return undefined;
    // What one argument lends stays where it is while the others are made.
    const lent: [Var, boolean][] = [];
    const args = f.params.map((p): Expr => {
      if (!p.ref) return this.value(p.ty, { depth, typed: true });
      const a = this.lend(p.ty, depth);
      const v = this.vars.find((x) => x.name === rootOf(a));
      if (v) {
        lent.push([v, v.pinned]);
        v.pinned = true;
      }
      return { op: "un", sign: "&", a, ty: p.ty };
    });
    for (const [v, pinned] of lent.reverse()) v.pinned = pinned;
    return { op: "call", fn: f.name, args, method: f.method, ty: f.ret ?? I32 };
  }

  /** Something to read a value of the type from. */
  lend(ty: Ty, depth: number): Expr {
    // A function may write through the reference, so the counter of a loop and the target of an update are not lent.
    const counters = new Set(this.vars.filter((v) => v.kind === "fixed" || (v.frozen && !owned(v.ty))).map((v) => v.name));
    const from = this.places((t) => same(t, ty)).filter((p) => (p.op === "var" || owned(ty)) && !counters.has(rootOf(p)));
    if (from.length > 0 && this.r.chance(75)) return this.read(from);
    if (!owned(ty) || ty.k === "vec") {
      if (from.length > 0) return this.read(from);
    }
    // The value of `?` or of a call: a temporary of the block.
    const e = this.value(ty, { depth: Math.max(depth, 0), typed: false });
    return e.op === "var" || e.op === "cond" ? { op: "same", a: e, ty } : e;
  }

  callClosure(c: Clo, depth: number): Expr | undefined {
    if (!this.spend(8)) return undefined;
    return { op: "closure", name: c.name, arg: this.number(I32, depth), generic: !!c.ty && this.r.chance(50), ty: c.ty ?? I32 };
  }

  lambda(ty: Ty, depth: number): Expr {
    const arg = this.number(I32, Math.min(depth, 1));
    const param = this.name("a");
    return { op: "lambda", param, body: this.closureBody(param, ty), arg, ty };
  }

  closureBody(param: string, ty: Ty | undefined): Stmt[] {
    const { ret, fails, labels, fuel, leaving, inTry } = this;
    this.inTry = false;
    this.ret = ty;
    this.fails = ty && successOf(ty) ? ty : undefined;
    this.labels = [];
    this.leaving = false;
    this.level++;
    this.fuel = Math.min(fuel, 2 + this.r.below(5));
    // What the body reads must still be there when the closure runs.
    for (const v of this.vars) v.pinned = v.pinned || v.state === State.Here;
    const body = this.body([this.variable(param, I32, "own")], 3);
    this.level--;
    Object.assign(this, { ret, fails, labels, fuel: fuel - 2, leaving, inTry });
    return body;
  }

  number(ty: Int, depth: number): Expr {
    const { r } = this;
    const literal = (): Expr => {
      if (r.chance(75)) return this.int(r.below(12) - (ty.signed ? 3 : 0), ty);
      const top = (1n << BigInt(ty.bits - (ty.signed ? 1 : 0))) - 1n;
      const v = r.pick([top, top - 1n, ty.signed ? -top : 0n, ty.signed ? -1n : top >> 1n, 1n << BigInt(r.below(ty.bits - 1))]);
      return { op: "int", v: String(v), ty };
    };
    const from = this.places((t) => same(t, ty));
    if (depth <= 0) return from.length > 0 && r.chance(65) ? this.read(from) : literal();
    const small = depth - 1;
    const options: [number, () => Expr | undefined][] = [
      [2, literal],
      [5, () => (from.length > 0 ? this.read(from) : undefined)],
      [6, () => this.arithmetic(ty, small)],
      [1, () => ({ op: "un", sign: r.pick(ty.signed ? ["-", "~"] : ["~"]), a: this.number(ty, small), ty })],
      [1, () => {
        const other = r.pick(INTS);
        return { op: "cast", a: this.number(other, small), ty };
      }],
      [1, () => {
        const c = this.condition(small);
        const { fails } = this;
        this.fails = undefined;
        const e: Expr = { op: "cond", c, a: this.number(ty, small), b: this.number(ty, small), ty };
        this.fails = fails;
        return e;
      }],
    ];
    if (ty.name === "i32") {
      options.push([2, () => (this.spend(1) ? { op: "tick", a: this.number(ty, small), ty } : undefined)]);
      options.push([5, () => (this.spend(1) ? { op: "look", a: this.lend(TOK, small), ty } : undefined)]);
      options.push([0.4, () => (this.spend(1) ? { op: "boom", a: this.number(ty, small), ty } : undefined)]);
      options.push([1, () => ({ op: "field", of: this.temporary(TOK, small), name: "n", ty })]);
      const classes = this.types.filter((t): t is Rec => t.k === "rec" && t.isClass);
      if (classes.length > 0) {
        options.push([1, () => {
          const c = r.pick(classes);
          return { op: "virtual", a: this.lend(c, small), base: c.base && r.chance(60) ? c.base.name : "", ty };
        }]);
      }
    }
    const funs = this.funs.filter((f) => f.ret && same(f.ret, ty));
    if (funs.length > 0) options.push([4, () => this.call(r.pick(funs), small)]);
    const closures = this.scopes.flatMap((s) => s.closures).filter((c) => c.ty && same(c.ty, ty));
    if (closures.length > 0) options.push([4, () => this.callClosure(r.pick(closures), small)]);
    const failing = this.failing(ty);
    if (failing.length > 0) options.push([3, () => this.attempt(ty, failing, small)]);
    // A plain field of a temporary that owns others.
    const holders = this.types.flatMap((t) => (t.k === "rec" ? fieldsOf(t).filter((f) => same(f.ty, ty)).map((f) => ({ t, f })) : []));
    if (holders.length > 0) {
      options.push([1, () => {
        const { t, f } = r.pick(holders);
        return { op: "field", of: this.temporary(t, small), name: f.name, ty };
      }]);
    }
    return r.weighted(options)() ?? literal();
  }

  /** A value that is no variable: reading a part of it leaves the rest to the block. */
  temporary(ty: Ty, depth: number): Expr {
    const failing = this.failing(ty);
    if (failing.length > 0 && this.r.chance(50)) return this.attempt(ty, failing, depth - 1);
    const funs = this.funs.filter((f) => f.ret && same(f.ret, ty));
    return (funs.length > 0 && this.r.chance(60) ? this.call(this.r.pick(funs), depth - 1) : undefined) ?? this.make(ty, { depth, typed: false });
  }

  arithmetic(ty: Int, depth: number): Expr {
    const { r } = this;
    const sign = r.pick(["+", "-", "*", "+", "-", "&", "|", "^", "/", "%", "<<", ">>"]);
    const a = this.number(ty, depth);
    if (sign === "<<" || sign === ">>") return { op: "bin", sign, a, b: this.int(r.below(ty.bits + 3), ty, r.chance(50)), ty };
    if (sign === "/" || sign === "%") {
      const b: Expr = r.chance(90)
        ? this.int(1 + r.below(9), ty, r.chance(50))
        : { op: "bin", sign: "|", a: this.number(ty, depth), b: this.int(1, ty), ty };
      return { op: "bin", sign, a, b, ty };
    }
    return { op: "bin", sign, a, b: this.number(ty, depth), ty };
  }

  condition(depth: number): Expr {
    const { r } = this;
    const from = this.places((t) => t.k === "bool");
    if (from.length > 0 && r.chance(20)) return this.read(from);
    if (depth > 0 && r.chance(25)) {
      const a = this.condition(depth - 1);
      const { fails } = this;
      this.fails = undefined;
      const before = this.save();
      const b = this.condition(depth - 1);
      this.join([before, this.save()]);
      this.fails = fails;
      return { op: "bin", sign: r.pick(["&&", "||"]), a, b, ty: BOOL };
    }
    if (depth > 0 && r.chance(10)) return { op: "un", sign: "!", a: this.condition(depth - 1), ty: BOOL };
    const ty = r.chance(75) ? I32 : r.pick(INTS);
    return { op: "bin", sign: r.pick(["==", "!=", "<", "<=", ">", ">="]), a: this.number(ty, depth), b: this.number(ty, depth > 1 ? 1 : 0), ty: BOOL };
  }

  // Statements.

  stmts(n: number): Stmt[] {
    const out: Stmt[] = [];
    for (let i = 0; i < n && this.fuel > 0; i++) {
      this.fuel--;
      const s = this.stmt();
      if (!s) continue;
      out.push(...s);
      if (ends(out)) break;
    }
    return out;
  }

  block(n = 3): Stmt[] {
    return this.scoped(() => {
      const out = this.stmts(1 + this.r.below(n));
      return ends(out) ? out : [...out, ...this.leave()];
    });
  }

  /** Now and then a statement that leaves the loop or the function; what it follows may move outer values. */
  leave(): Stmt[] {
    const { r } = this;
    if (!r.chance(18)) return [];
    if (this.inTry && this.labels.length === 0) return [];
    if (this.ret === undefined && this.labels.length === 0) return r.chance(50) ? [{ op: "return" }] : [];
    if (this.labels.length > 0 && r.chance(60)) {
      const at = r.below(this.labels.length);
      const inner = at === this.labels.length - 1;
      const to = this.labels[at]!;
      if (!inner && !to.name) return [];
      const label = !inner || (to.name && r.chance(30)) ? to.name : undefined;
      if (r.chance(35)) {
        this.jumps.push(this.save());
        return [{ op: "continue", label }];
      }
      this.leaving = true;
      this.leftLoops = to.loop;
      const last = r.chance(60) ? this.consume() : [];
      this.leaving = false;
      to.exits.push(this.save());
      this.jumps.push(this.save());
      return [...last, { op: "break", label }];
    }
    if (this.inTry) return [];
    this.leaving = true;
    this.leftLoops = 0;
    const e = this.ret && this.value(this.ret, { depth: 2, typed: true });
    this.leaving = false;
    return [{ op: "return", e }];
  }

  /** Moves an owned variable somewhere, if there is one. */
  consume(): Stmt[] {
    const vars = this.vars.filter((v) => owned(v.ty) && this.movable(v));
    if (vars.length === 0) return [];
    const v = this.r.pick(vars);
    v.state = State.Moved;
    return [{ op: "expr", e: { op: "same", a: this.use(v), ty: v.ty } }];
  }

  stmt(): Stmt[] | undefined {
    this.seen.clear();
    const { r } = this;
    const deep = this.scopes.length > 5;
    const nest = deep ? 0 : 1;
    return r.weighted<() => Stmt[] | undefined>([
      [9, () => this.local()],
      [5, () => this.assign()],
      [3, () => this.update()],
      [3, () => this.effect()],
      [3, () => (this.spend(1) ? [{ op: "say", e: r.chance(80) ? this.number(r.pick(INTS), 2) : this.condition(2) }] : undefined)],
      [1.5, () => this.consume()],
      [5 * nest, () => this.if()],
      [3 * nest, () => this.loop(() => {
        const name = this.name("k");
        const n = 1 + r.below(3);
        const form = r.pick(["range", "while", "do", "c"] as const);
        return { vars: () => this.declare(name, I32, "fixed"), make: (label, body): Stmt => ({ op: "count", name, n, form, label, body }) };
      })],
      [3 * nest, () => this.each()],
      [5 * nest, () => this.switch()],
      [1 * nest, () => {
        const e = this.number(I32, 1);
        const values = [0, 1, 2, 3].filter(() => r.chance(60));
        const bodies = this.branches([...values.map(() => () => this.block(2)), () => this.block(2)]);
        return [{ op: "match", e, arms: values.map((v, i) => ({ v: String(v), body: bodies[i]! })), default: bodies.at(-1)! }];
      }],
      [1.5 * nest, () => [{ op: "block", body: this.block() }]],
      [2 * nest, () => this.try()],
      [1.5, () => this.defer()],
      [2 * (this.level === 0 ? nest : 0), () => this.closure()],
      [1 * nest, () => this.heap()],
      [2, () => this.vecop()],
      [1, () => this.ref()],
    ])();
  }

  local(): Stmt[] {
    const { r } = this;
    const name = this.name();
    const ty = this.part(30);
    if (!KNOWN.noValue && r.chance(6) && owned(ty) && zeroable(ty)) {
      this.declare(name, ty);
      return [{ op: "zero", name, type: ty }];
    }
    if (ty.k === "vec") {
      const at = this.declare(name, ty);
      const fill = Array.from({ length: 1 + r.below(3) }, (): Stmt => {
        // The list is no operand of its own values.
        at.pinned = true;
        const e = this.value(ty.elem, { depth: 1, typed: true });
        at.pinned = false;
        return { op: "vecop", kind: "push", vec: this.use(at), at: 0, e };
      });
      return [{ op: "local", name, e: this.make(ty, NO), typed: false }, ...fill];
    }
    if (ty.k === "tuple" && r.chance(40)) {
      const e = this.value(ty, { depth: 2, typed: false });
      const names = ty.tys.map(() => this.name());
      ty.tys.forEach((t, i) => this.declare(names[i]!, t));
      return [{ op: "destructure", names, e }];
    }
    const typed = r.chance(60);
    const e = this.value(ty, { depth: 3, typed });
    this.declare(name, ty);
    return [{ op: "local", name, e, typed }];
  }

  assign(): Stmt[] | undefined {
    const { r } = this;
    const gone = this.vars.filter((v) => v.state !== State.Here && this.assignable(v));
    const wholes = this.vars.filter((v) => this.assignable(v));
    if (wholes.length === 0) return undefined;
    if (r.chance(30)) {
      // A part: its owner stays where it is while the value is made.
      const parts = this.places((t) => t.k !== "vec", true).filter((p) => p.op !== "var");
      if (parts.length > 0) {
        const to = r.pick(parts);
        const owner = rootOf(to);
        const v = this.vars.find((x) => x.name === owner)!;
        const { pinned } = v;
        v.pinned = true;
        const e = this.value(to.ty, { depth: 2, typed: true });
        v.pinned = pinned;
        return [{ op: "assign", to, e }];
      }
    }
    const v = r.pick(gone.length > 0 && r.chance(60) ? gone : wholes);
    const { pinned } = v;
    if (v.kind === "ref") v.pinned = true;
    const made = this.value(v.ty, { depth: 2, typed: true });
    const e = KNOWN.selfAssign && made.op === "var" ? this.behindCall(made) : made;
    v.pinned = pinned;
    v.state = State.Here;
    if (owned(v.ty)) this.tries.forEach((t, i) => i >= v.tries && t.add(v));
    return [{ op: "assign", to: this.use(v), e }];
  }

  update(): Stmt[] | undefined {
    const { r } = this;
    const to = this.places((t) => t.k === "int", true);
    if (to.length === 0) return undefined;
    const p = r.pick(to);
    const v = this.vars.find((x) => x.name === rootOf(p))!;
    const { pinned } = v;
    const { frozen } = v;
    v.pinned = v.frozen = true;
    const e = this.number(p.ty as Int, 2);
    Object.assign(v, { pinned, frozen });
    return [{ op: "update", to: p, sign: r.pick(["+", "-", "*", "&", "|", "^"]), e }];
  }

  /** A call for what it prints; its result is discarded. */
  effect(): Stmt[] | undefined {
    const { r } = this;
    const closures = this.scopes.flatMap((s) => s.closures);
    if (closures.length > 0 && r.chance(50)) {
      const e = this.callClosure(r.pick(closures), 1);
      return e && [{ op: "expr", e }];
    }
    if (this.funs.length > 0 && r.chance(70)) {
      const e = this.call(r.pick(this.funs), 2);
      return e && [{ op: "expr", e }];
    }
    return this.spend(1) ? [{ op: "expr", e: { op: "tick", a: this.number(I32, 2), ty: I32 } }] : undefined;
  }

  if(): Stmt[] {
    const c = this.condition(2);
    const bodies = this.r.chance(60)
      ? this.branches([() => this.block(), () => (this.r.chance(25) ? this.if() : this.block())])
      : this.branches([() => this.block()], true);
    return [{ op: "if", c, then: bodies[0]!, else: bodies[1] }];
  }

  loop(start: () => { vars: () => void; make: (label: string | undefined, body: Stmt[]) => Stmt }): Stmt[] {
    const name = this.r.chance(30) ? this.name("l") : undefined;
    const { vars, make } = start();
    const before = this.save();
    const label = { name, loop: this.loops, exits: [] as Map<Var, State>[] };
    this.loops++;
    this.labels.push(label);
    const body = this.scoped(() => {
      vars();
      return this.block();
    });
    this.labels.pop();
    this.loops--;
    // The body moves an outer value only on its way out.
    this.restore(before);
    this.join([before, ...label.exits]);
    return [make(name, body)];
  }

  each(): Stmt[] | undefined {
    const { r } = this;
    const lists = this.places((t) => t.k === "array" || t.k === "vec");
    const made = this.types.filter((t) => t.k === "array");
    let over: Expr;
    let pin: Var | undefined;
    if (lists.length > 0 && r.chance(75)) {
      over = r.pick(lists);
      pin = this.vars.find((v) => v.name === rootOf(over as Place));
    } else if (made.length > 0) over = this.temporary(r.pick(made), 1);
    else return undefined;
    const ty = over.ty.k === "array" || over.ty.k === "vec" ? over.ty.elem : I32;
    const name = this.name("x"), index = r.chance(40) ? this.name("k") : undefined;
    // The list must not change while the loop reads it.
    const was = pin && { pinned: pin.pinned, frozen: pin.frozen };
    if (pin) Object.assign(pin, { pinned: true, frozen: true });
    const vec = this.noVecs;
    this.noVecs = true;
    const out = this.loop(() => ({
      vars: () => {
        this.declare(name, ty, "ref");
        if (index) this.declare(index, I32, "fixed");
      },
      make: (label, body): Stmt => ({ op: "each", name, index, over, label, body }),
    }));
    this.noVecs = vec;
    if (pin) Object.assign(pin, was);
    return out;
  }
  /** Inside a loop over a list no list grows or is replaced. */
  noVecs = false;

  switch(): Stmt[] | undefined {
    const { r } = this;
    const enums = this.types.filter((t): t is Enum => t.k === "enum");
    if (enums.length === 0) return undefined;
    const from = this.places((t) => t.k === "enum");
    const vars = this.vars.filter((v) => v.ty.k === "enum" && v.kind === "own" && v.state === State.Here);
    let e: Expr;
    let subject: Var | undefined;
    if (vars.length > 0 && r.chance(50)) {
      subject = r.pick(vars);
      e = this.use(subject);
    } else if (from.length > 0 && r.chance(50)) {
      e = r.pick(from);
      if (e.op === "var" && !e.ref) subject = this.vars.find((v) => v.name === (e as { name: string }).name);
    } else e = this.value(r.pick(enums), { depth: 2, typed: false });
    if (e.op === "var" && !e.ref && !subject) return undefined;
    const ty = e.ty as Enum;
    const place = e.op === "field" || e.op === "item" || e.op === "index" || (e.op === "var" && e.ref);
    const mayTake = !place && (!subject || this.movable(subject));
    const root = place ? this.vars.find((v) => v.name === rootOf(e as Place)) : subject;
    const picked = ty.variants.map((_, i) => i).filter(() => r.chance(75));
    const all = picked.length === ty.variants.length;
    const shapes = picked.map((i) => ({ i, names: ty.variants[i]!.tys.map((t) => (r.chance(75) && (mayTake || place || !owned(t)) ? this.name("b") : "_")) }));
    const run = (s: { i: number; names: string[] }) => () =>
      this.scoped(() => {
        const tys = ty.variants[s.i]!.tys;
        const takes = mayTake && s.names.some((n, k) => n !== "_" && owned(tys[k]!));
        if (takes && subject) subject.state = State.Moved;
        const was = root && { pinned: root.pinned, frozen: root.frozen };
        if (!takes && root) Object.assign(root, { pinned: true, frozen: true });
        s.names.forEach((n, k) => n !== "_" && this.declare(n, tys[k]!, takes && owned(tys[k]!) ? "own" : "lent"));
        const body = this.block();
        if (root) Object.assign(root, was);
        return body;
      });
    const bodies = this.branches([...shapes.map(run), ...(all ? [] : [() => this.block(2)])]);
    const arms: Arm[] = shapes.map((s, k) => ({ ...s, body: bodies[k]! }));
    return [{ op: "switch", e, arms, default: all ? undefined : bodies.at(-1) }];
  }

  /** Inside a `try`, where no `return` may stand (KNOWN.tryReturn). */
  inTry = false;
  /** The states at each `break` and `continue` made so far. */
  jumps: Map<Var, State>[] = [];
  /** For each `try` body around, the outer variables it assigned. */
  tries: Set<Var>[] = [];

  try(): Stmt[] {
    const before = this.save();
    const { fails, inTry, tryLoops } = this;
    this.tryLoops = this.loops;
    const jumped = this.jumps.length;
    const touched = new Set<Var>();
    this.tries.push(touched);
    if (KNOWN.tryReturn) Object.assign(this, { fails: undefined, inTry: true });
    const body = this.block();
    Object.assign(this, { fails, inTry, tryLoops });
    this.tries.pop();
    const done = this.save();
    // The body may have stopped anywhere, on a path that leaves it with a jump too.
    this.join([before, done, ...this.jumps.slice(jumped)]);
    for (const v of touched) v.state = State.Maybe;
    const start = this.save();
    const rest = this.block(2);
    const ways: Map<Var, State>[] = [];
    if (!ends(body)) ways.push(done);
    if (!ends(rest)) ways.push(this.save());
    if (ways.length > 0) this.join(ways);
    else this.restore(start);
    return [{ op: "try", body, catch: rest }];
  }

  defer(): Stmt[] | undefined {
    if (!this.spend(2)) return undefined;
    const { fails } = this;
    this.fails = undefined;
    // It reads its variables when the block ends, so they stay; it makes no temporaries.
    const toks = this.places((t) => t.k === "tok").filter((p) => !p.op.startsWith("index"));
    let e: Expr = { op: "tick", a: this.int(this.r.below(50)), ty: I32 };
    if (toks.length > 0 && !(KNOWN.tryDefer && this.tries.length > 0) && this.r.chance(60)) {
      const p = this.r.pick(toks);
      this.vars.find((v) => v.name === rootOf(p))!.pinned = true;
      e = { op: "look", a: p, ty: I32 };
    }
    this.fails = fails;
    return [{ op: "defer", e }];
  }

  closure(): Stmt[] {
    const name = this.name("c"), param = this.name("a");
    const ty = this.r.chance(70) ? this.part(40) : undefined;
    const body = this.closureBody(param, ty);
    this.scopes.at(-1)!.closures.push({ name, ty });
    return [{ op: "closure", name, param, result: ty, body }];
  }

  heap(): Stmt[] | undefined {
    const recs = this.types.filter((t): t is Rec => t.k === "rec" && !t.generic);
    if (recs.length === 0) return undefined;
    const ty = this.r.pick(recs);
    const e = this.make(ty, { depth: 2, typed: true });
    const name = this.name("h");
    const body = this.scoped(() => {
      this.declare(name, ty, "ref").pinned = true;
      return this.block();
    });
    return [{ op: "heap", name, e, as: ty.base && this.r.chance(50) ? ty.base.name : undefined, body }];
  }

  vecop(): Stmt[] | undefined {
    const { r } = this;
    if (this.noVecs) return undefined;
    const lists = this.places((t) => t.k === "vec", true);
    if (lists.length === 0) return undefined;
    const vec = r.pick(lists);
    const kind = r.pick(["push", "push", "insert", "clear", "truncate", "swap"] as const);
    const elem = vec.ty.k === "vec" ? vec.ty.elem : I32;
    const v = this.vars.find((x) => x.name === rootOf(vec))!;
    const { pinned } = v;
    v.pinned = true;
    const e = kind === "push" || kind === "insert" ? this.value(elem, { depth: 2, typed: true }) : undefined;
    v.pinned = pinned;
    return [{ op: "vecop", kind, vec, at: kind === "truncate" ? r.below(3) : 0, e }];
  }

  ref(): Stmt[] | undefined {
    const from = this.places((t) => owned(t), true).filter((p) => p.op !== "index");
    if (from.length === 0) return undefined;
    const p = this.r.pick(from);
    const v = this.vars.find((x) => x.name === rootOf(p))!;
    if (p.op !== "var") return undefined;
    v.pinned = true;
    const name = this.name("r");
    this.declare(name, p.ty, "ref").pinned = true;
    return [{ op: "ref", name, e: p }];
  }
}

/** The variable a place is a part of. */
export function rootOf(e: Expr): string {
  if (e.op === "var") return e.name;
  if (e.op === "field" || e.op === "item" || e.op === "index") return rootOf(e.of);
  return "";
}

/** Whether control never reaches the end of the statements. */
export function ends(body: Stmt[]): boolean {
  const s = body.at(-1);
  if (!s) return false;
  switch (s.op) {
    case "return":
    case "break":
    case "continue": return true;
    case "block":
    case "heap": return ends(s.body);
    case "if": return ends(s.then) && !!s.else && ends(s.else);
    case "switch": return s.arms.every((a) => ends(a.body)) && (!s.default || ends(s.default));
    case "match": return s.arms.every((a) => ends(a.body)) && ends(s.default);
    default: return false;
  }
}
