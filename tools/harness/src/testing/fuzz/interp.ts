// The reference interpreter: runs a program tree by the rules of the language documentation and gives
// the lines the compiled program must print. It shares nothing with the compiler, so a wrong answer
// the compiler gives at every level still shows.
import type { Expr, Fn, Program, Stmt } from "./ir";
import { fieldsOf, type Int, owned, type Rec, show, type Ty } from "./types";

/** The program is no valid test: it breaks a rule, runs too long, or does what no rule covers. */
export class Invalid extends Error {}

/** An aggregate, an object or an enum: its parts are places of their own. */
interface Obj {
  parts: Cell[];
  /** The variant of an enum. */
  tag: number;
  /** The number of a `Tok`; 0 for one made of zero bytes. */
  id: number;
  alive: boolean;
}
type Val = bigint | boolean | Obj;
/** A place. `v` is undefined once the value has moved away. */
interface Cell {
  ty: Ty;
  v?: Val;
}
type Scope = (Cell | (() => void))[];
interface Closure {
  param: string;
  body: Stmt[];
  frame: Frame;
}
interface Frame {
  vars: Map<string, Cell>;
  closures: Map<string, Closure>;
  scopes: Scope[];
}

class Panic extends Error {}
type Flow = undefined | { op: "break" | "continue"; label?: string } | { op: "return"; v?: Val } ;
/** The failure of a `?` on its way out of the function. */
class Fail {
  constructor(readonly tag: number, readonly v?: Val) {}
}

const MAX_LINES = 1200;
const MAX_STEPS = 30_000;

export interface InterpOptions {
  /** Refuse a program that panics while a finished operand waits for the rest of its expression. */
  noPendingPanics: boolean;
}

export function wrap(t: Int, v: bigint): bigint {
  return t.signed ? BigInt.asIntN(t.bits, v) : BigInt.asUintN(t.bits, v);
}

export function interpret(p: Program, opts: InterpOptions): string[] {
  try {
    return new Interp(p, opts).run();
  } catch (e) {
    // A cut of the reducer left a tree whose types do not fit.
    if (e instanceof TypeError || e instanceof SyntaxError) throw new Invalid(e.message);
    throw e;
  }
}

class Interp {
  readonly out: string[] = [];
  readonly fns: Map<string, Fn>;
  made = 0;
  live = 0;
  steps = 0;
  /** Owned operands that wait for the rest of their expression. */
  pending: Cell[] = [];
  frame!: Frame;
  /** Values of `?` operands that ran before the rest of their statement. */
  ready = new Map<Expr, Cell>();

  constructor(readonly p: Program, readonly opts: InterpOptions) {
    this.fns = new Map(p.fns.map((f) => [f.name, f]));
  }

  run(): string[] {
    for (const body of this.p.main) {
      try {
        this.invoke(new Map(), body);
      } catch (e) {
        if (!(e instanceof Panic)) throw e;
        this.unwound(0);
        this.say("caught");
      }
      this.say(`= ${this.live}`);
    }
    return this.out;
  }

  say(line: string): void {
    this.out.push(line);
    if (this.out.length > MAX_LINES) throw new Invalid("too many lines");
  }

  /** A `catch` was reached: the operands that waited above `keep` belong to no scope. */
  unwound(keep: number): void {
    if (this.pending.length <= keep) return;
    if (this.opts.noPendingPanics) throw new Invalid("panic with a pending operand");
    while (this.pending.length > keep) this.dropCell(this.pending.pop()!);
  }

  // Values.

  cell(ty: Ty, v?: Val): Cell {
    return { ty, v };
  }

  obj(parts: Cell[], tag = 0, id = 0): Obj {
    return { parts, tag, id, alive: true };
  }

  zero(ty: Ty): Val {
    switch (ty.k) {
      case "int": return 0n;
      case "bool": return false;
      case "tok": return this.obj([this.cell({ k: "int", name: "i32", bits: 32, signed: true }, 0n)]);
      case "rec": return this.obj(fieldsOf(ty).map((f) => this.cell(f.ty, this.zero(f.ty))));
      case "tuple": return this.obj(ty.tys.map((t) => this.cell(t, this.zero(t))));
      case "array": return this.obj(Array.from({ length: ty.n }, () => this.cell(ty.elem, this.zero(ty.elem))));
      default: throw new Invalid(`no zero of ${show(ty)}`);
    }
  }

  copy(v: Val): Val {
    if (typeof v !== "object") return v;
    return { ...v, parts: v.parts.map((c) => this.cell(c.ty, c.v === undefined ? undefined : this.copy(c.v))) };
  }

  /** Takes the value of a place: an owned value moves, another one is copied. */
  take(c: Cell): Val {
    const v = this.read(c);
    if (!owned(c.ty)) return this.copy(v);
    c.v = undefined;
    return v;
  }

  read(c: Cell): Val {
    if (c.v === undefined) throw new Invalid("use of a moved value");
    if (typeof c.v === "object" && !c.v.alive) throw new Invalid("use of a dropped value");
    return c.v;
  }

  objOf(c: Cell): Obj {
    const v = this.read(c);
    if (typeof v !== "object") throw new Invalid("not an object");
    return v;
  }

  dropCell(c: Cell): void {
    const v = c.v;
    if (v === undefined || !owned(c.ty)) return;
    c.v = undefined;
    if (typeof v !== "object") throw new Invalid("owned scalar");
    this.dropObj(c.ty, v);
  }

  dropObj(ty: Ty, o: Obj): void {
    if (!o.alive) throw new Invalid("dropped twice");
    o.alive = false;
    const back = (cells: Cell[]) => {
      for (let i = cells.length - 1; i >= 0; i--) this.dropCell(cells[i]!);
    };
    switch (ty.k) {
      case "tok":
        if (o.id !== 0) {
          this.live--;
          this.say(`d${o.id}`);
        }
        break;
      case "rec": this.dropRec(ty, o); break;
      // The payload of a variant is dropped first value first.
      case "enum": for (const c of o.parts) this.dropCell(c); break;
      default: back(o.parts);
    }
  }

  dropRec(r: Rec, o: Obj): void {
    if (r.isClass) this.say(`x${r.name.slice(1)}`);
    const start = r.base ? fieldsOf(r.base).length : 0;
    for (let i = start + r.fields.length - 1; i >= start; i--) this.dropCell(o.parts[i]!);
    if (r.base) this.dropRec(r.base, o);
  }

  // Scopes.

  get scope(): Scope {
    return this.frame.scopes[this.frame.scopes.length - 1]!;
  }

  /** Runs `f` in a scope of its own, whose values and deferred statements end with it, newest first. */
  within<T>(f: () => T): T {
    const { frame } = this;
    const scope: Scope = [];
    frame.scopes.push(scope);
    let panic: Panic | undefined, result: T | undefined, fail: Fail | undefined;
    try {
      result = f();
    } catch (e) {
      if (e instanceof Panic) panic = e;
      else if (e instanceof Fail) fail = e;
      else throw e;
    }
    this.frame = frame;
    while (scope.length > 0) {
      const last = scope.pop()!;
      if (typeof last === "function") last();
      else this.dropCell(last);
    }
    frame.scopes.pop();
    if (panic) throw panic;
    if (fail) throw fail;
    return result as T;
  }

  declare(name: string, c: Cell): Cell {
    this.frame.vars.set(name, c);
    this.scope.push(c);
    return c;
  }

  // Calls.

  /** Runs a body with its variables in a frame of its own; what it returns. */
  invoke(vars: Map<string, Cell>, body: Stmt[], params: Cell[] = [], outer?: Frame): Val | undefined {
    const caller = this.frame;
    this.frame = outer
      ? { vars: new OverlayMap(outer.vars, vars), closures: outer.closures, scopes: [] }
      : { vars, closures: new Map(), scopes: [] };
    try {
      return this.within(() => {
        this.scope.push(...params);
        const flow = this.block(body);
        return flow?.op === "return" ? flow.v : undefined;
      });
    } catch (e) {
      if (e instanceof Fail) return this.obj(e.v === undefined ? [] : [this.cell({ k: "int", name: "i32", bits: 32, signed: true }, e.v)], e.tag);
      throw e;
    } finally {
      this.frame = caller;
    }
  }

  callClosure(c: Closure, arg: Val): Val | undefined {
    const cell = this.cell({ k: "int", name: "i32", bits: 32, signed: true }, arg);
    return this.invoke(new Map([[c.param, cell]]), c.body, [], c.frame);
  }

  // Expressions.

  /** Evaluates operands in order; an owned one waits for the others. */
  operands(es: Expr[]): Cell[] {
    const mark = this.pending.length;
    const cells = es.map((e) => {
      const c = e.op === "un" && e.sign === "&" ? this.place(e.a) : this.cell(e.ty, this.eval(e));
      if (!(e.op === "un" && e.sign === "&") && owned(e.ty)) this.pending.push(c);
      return c;
    });
    // A later operand may have moved what an earlier one points to.
    for (const e of es) if (e.op === "un" && e.sign === "&") this.lentStays(e.a);
    this.pending.length = mark;
    return cells;
  }

  /** Refuses a program whose reference points into a variable that moved away since. */
  lentStays(e: Expr): void {
    if (e.op === "field" || e.op === "item" || e.op === "index") this.lentStays(e.of);
    else if (e.op === "var") this.place(e);
  }

  /** The value of a statement's expression: its `?` operands run first. */
  whole(e: Expr): Val {
    this.hoist(e);
    return this.eval(e);
  }

  /** Runs the `?` operands of `e` that run on every path, in the order written. */
  hoist(e: Expr): void {
    const walk = (x: Expr): void => {
      if (x.op === "cond") return walk(x.c);
      if (x.op === "bin" && (x.sign === "&&" || x.sign === "||")) return walk(x.a);
      if (x.op === "lambda") return walk(x.arg);
      for (const v of Object.values(x)) {
        if (Array.isArray(v)) v.forEach((y) => typeof y === "object" && "op" in y && walk(y as Expr));
        else if (v && typeof v === "object" && "op" in v) walk(v as Expr);
      }
      if (x.op === "try") this.ready.set(x, this.propagate(x.a));
    };
    walk(e);
  }

  propagate(e: Expr): Cell {
    const o = this.eval(e) as Obj;
    if (o.tag !== 0) throw new Fail(o.tag, o.parts[0]?.v);
    const c = o.parts[0]!;
    this.scope.push(c);
    return c;
  }

  /** The place an expression names; a value gets a hidden one that ends with the block. */
  place(e: Expr): Cell {
    switch (e.op) {
      case "var": {
        const c = this.frame.vars.get(e.name);
        if (!c) throw new Invalid(`no variable ${e.name}`);
        this.read(c);
        return c;
      }
      case "field": {
        const c = this.place(e.of);
        if (e.of.ty.k === "tok") return this.objOf(c).parts[0]!;
        const i = fieldsOf(e.of.ty as Rec).findIndex((f) => f.name === e.name);
        return this.part(c, i);
      }
      case "item": return this.part(this.place(e.of), e.i);
      case "index": {
        const c = this.place(e.of);
        const i = this.eval(e.at) as bigint;
        const o = this.objOf(c);
        if (i < 0n || i >= BigInt(o.parts.length)) throw new Panic("index");
        return this.part(c, Number(i));
      }
      case "try": {
        const c = this.ready.get(e);
        if (!c) throw new Invalid("a `?` that did not run");
        this.ready.delete(e);
        return c;
      }
      default: {
        const c = this.cell(e.ty, this.eval(e));
        this.scope.push(c);
        return c;
      }
    }
  }

  part(c: Cell, i: number): Cell {
    const p = this.objOf(c).parts[i];
    if (!p) throw new Invalid("no such part");
    return p;
  }

  num(e: Expr): bigint {
    const v = this.eval(e);
    if (typeof v !== "bigint") throw new Invalid("not a number");
    return v;
  }

  eval(e: Expr): Val {
    if (++this.steps > MAX_STEPS) throw new Invalid("too many steps");
    switch (e.op) {
      case "var":
      case "try": return this.take(this.place(e));
      case "field":
      case "item":
      case "index":
        if (owned(e.ty)) throw new Invalid("a part moves out");
        return this.take(this.place(e));
      case "int": return wrap(e.ty as Int, BigInt(e.v));
      case "bool": return e.v;
      case "bin": return this.binary(e);
      case "un": {
        const v = this.eval(e.a);
        if (typeof v === "boolean") return !v;
        return wrap(e.ty as Int, e.sign === "-" ? -(v as bigint) : ~(v as bigint));
      }
      case "cast": {
        const v = this.eval(e.a);
        return wrap(e.ty as Int, typeof v === "boolean" ? (v ? 1n : 0n) : (v as bigint));
      }
      case "cond": {
        const branch = this.eval(e.c) ? e.a : e.b;
        return this.whole(branch);
      }
      case "tok": {
        const n = this.num(e.n);
        const id = ++this.made;
        if (id > 4000) throw new Invalid("too many objects");
        this.live++;
        this.say(`m${id} ${n}`);
        return this.obj([this.cell(e.n.ty, n)], 0, id);
      }
      case "tick": {
        const n = this.num(e.a);
        this.say(`t${n}`);
        return n;
      }
      case "look": {
        const o = this.objOf(this.place(e.a));
        this.say(`l${o.id} ${o.parts[0]!.v}`);
        return o.parts[0]!.v!;
      }
      case "boom": {
        const n = this.num(e.a);
        this.say(`b${n}`);
        if (n % 2n !== 0n) throw new Panic("boom");
        return n;
      }
      case "rec": {
        const cells = this.operands(e.args);
        const parts: Cell[] = [];
        e.order.forEach((f, i) => (parts[f] = cells[i]!));
        fieldsOf(e.ty as Rec).forEach((f, i) => (parts[i] ??= this.cell(f.ty, this.zero(f.ty))));
        return this.obj(parts);
      }
      case "tuple":
      case "array": return this.obj(this.operands(e.args));
      case "vec": return this.obj([]);
      case "variant": return this.obj(this.operands(e.args), e.i);
      case "call": {
        const f = this.fns.get(e.fn);
        if (!f) throw new Invalid(`no function ${e.fn}`);
        const args = this.operands(e.args);
        if (args.length !== f.params.length) throw new Invalid("argument count");
        const vars = new Map(f.params.map((p, i) => [p.name, args[i]!]));
        const v = this.invoke(vars, f.body, args.filter((_, i) => !f.params[i]!.ref));
        if (f.ret && v === undefined) throw new Invalid("no result");
        return v ?? 0n;
      }
      case "same": return this.eval(e.a);
      case "pick": {
        const [c, a, b] = this.operands([e.c, e.a, e.b]) as [Cell, Cell, Cell];
        const v = this.take(c.v ? a : b);
        this.dropCell(b);
        this.dropCell(a);
        return v;
      }
      case "unwrapOr": {
        const [a, b] = this.operands([e.a, e.b]) as [Cell, Cell];
        const o = a.v as Obj;
        const v = o.tag === 0 ? this.take(o.parts[0]!) : this.take(b);
        this.dropCell(b);
        this.dropCell(a);
        return v;
      }
      case "closure": {
        const c = this.frame.closures.get(e.name);
        if (!c) throw new Invalid(`no closure ${e.name}`);
        const v = this.callClosure(c, this.num(e.arg));
        return v ?? 0n;
      }
      case "lambda": {
        const { frame } = this;
        return this.callClosure({ param: e.param, body: e.body, frame }, this.num(e.arg)) ?? 0n;
      }
      case "virtual": {
        const c = this.place(e.a);
        this.objOf(c);
        return BigInt((c.ty as Rec).name.slice(1));
      }
    }
  }

  binary(e: Expr & { op: "bin" }): Val {
    if (e.sign === "&&") return this.eval(e.a) ? this.whole(e.b) : false;
    if (e.sign === "||") return this.eval(e.a) ? true : this.whole(e.b);
    const a = this.eval(e.a), b = this.eval(e.b);
    switch (e.sign) {
      case "==": return a === b;
      case "!=": return a !== b;
      case "<": return a < b;
      case "<=": return a <= b;
      case ">": return a > b;
      case ">=": return a >= b;
    }
    return arith(e.ty as Int, e.sign, a as bigint, b as bigint);
  }

  // Statements.

  block(body: Stmt[]): Flow {
    return this.within(() => {
      for (const s of body) {
        const flow = this.stmt(s);
        if (flow) return flow;
      }
      return undefined;
    });
  }

  /** What a loop does after its body: whether it ends, and what goes on to the statements around it. */
  after(flow: Flow, label?: string): { stop: boolean; flow?: Flow } {
    if (!flow) return { stop: false };
    if (flow.op === "return" || (flow.label && flow.label !== label)) return { stop: true, flow };
    return { stop: flow.op === "break" };
  }

  stmt(s: Stmt): Flow {
    if (++this.steps > MAX_STEPS) throw new Invalid("too many steps");
    switch (s.op) {
      case "local": this.declare(s.name, this.cell(s.e.ty, this.whole(s.e))); return;
      case "zero": this.declare(s.name, this.cell(s.type, this.zero(s.type))); return;
      case "destructure": {
        const o = this.whole(s.e) as Obj;
        s.names.forEach((n, i) => this.declare(n, o.parts[i]!));
        return;
      }
      case "ref": this.hoist(s.e); this.frame.vars.set(s.name, this.place(s.e)); return;
      case "assign": {
        const v = this.whole(s.e);
        const waiting = this.cell(s.e.ty, v);
        if (owned(s.e.ty)) this.pending.push(waiting);
        const to = s.to.op === "var" ? this.frame.vars.get(s.to.name) : this.place(s.to);
        if (owned(s.e.ty)) this.pending.pop();
        if (!to) throw new Invalid("no target");
        this.dropCell(to);
        to.v = v;
        return;
      }
      case "update": {
        const v = this.whole(s.e);
        const to = this.place(s.to);
        to.v = arith(to.ty as Int, s.sign, this.read(to) as bigint, v as bigint);
        return;
      }
      case "expr": {
        if (s.e.op === "closure" || s.e.op === "call" || s.e.op === "tok" || s.e.op === "lambda" || owned(s.e.ty)) {
          this.dropCell(this.cell(s.e.ty, this.whole(s.e)));
        } else this.whole(s.e);
        return;
      }
      case "say": {
        const v = this.whole(s.e);
        this.say(`v${typeof v === "boolean" ? (v ? 1 : 0) : v}`);
        return;
      }
      case "if": return this.whole(s.c) ? this.block(s.then) : s.else ? this.block(s.else) : undefined;
      case "count": {
        for (let i = 0; i < s.n; i++) {
          const flow = this.within(() => {
            this.frame.vars.set(s.name, this.cell({ k: "int", name: "i32", bits: 32, signed: true }, BigInt(i)));
            return this.block(s.body);
          });
          const end = this.after(flow, s.label);
          if (end.stop) return end.flow;
        }
        return;
      }
      case "each": {
        // The list itself ends with the loop, the temporaries that made it with the block.
        const isPlace = ["var", "field", "item", "index", "try"].includes(s.over.op);
        this.hoist(s.over);
        const list = isPlace ? undefined : this.cell(s.over.ty, this.eval(s.over));
        return this.within(() => {
          if (list) this.scope.push(list);
          const o = this.objOf(list ?? this.place(s.over));
          for (let i = 0; i < o.parts.length; i++) {
            this.frame.vars.set(s.name, o.parts[i]!);
            if (s.index) this.frame.vars.set(s.index, this.cell({ k: "int", name: "i32", bits: 32, signed: true }, BigInt(i)));
            const end = this.after(this.block(s.body), s.label);
            if (end.stop) return end.flow;
          }
          return undefined;
        });
      }
      case "switch": return this.switch(s);
      case "match": {
        const v = this.whole(s.e);
        return this.block(s.arms.find((a) => BigInt(a.v) === v)?.body ?? s.default);
      }
      case "block": return this.block(s.body);
      case "return": return { op: "return", v: s.e && this.whole(s.e) };
      case "break":
      case "continue": return { op: s.op, label: s.label };
      case "try": {
        const { frame } = this;
        const keep = this.pending.length, depth = frame.scopes.length;
        try {
          return this.block(s.body);
        } catch (e) {
          if (!(e instanceof Panic)) throw e;
          this.frame = frame;
          frame.scopes.length = depth;
          this.unwound(keep);
          return this.within(() => {
            this.say("t-1");
            return this.block(s.catch);
          });
        }
      }
      case "defer": {
        const { frame } = this;
        this.scope.push(() => {
          this.frame = frame;
          this.within(() => this.eval(s.e));
        });
        return;
      }
      case "closure": this.frame.closures.set(s.name, { param: s.param, body: s.body, frame: this.frame }); return;
      case "heap": {
        const c = this.cell(s.e.ty, this.whole(s.e));
        return this.within(() => {
          this.frame.vars.set(s.name, c);
          this.scope.push(c);
          return this.block(s.body);
        });
      }
      case "vecop": {
        const value = s.e && this.cell(s.e.ty, this.whole(s.e));
        const o = this.objOf(this.place(s.vec));
        if (s.kind === "swap") o.parts.reverse();
        else if (s.kind === "clear" || s.kind === "truncate") {
          const n = s.kind === "clear" ? 0 : s.at;
          while (o.parts.length > n) this.dropCell(o.parts.pop()!);
        } else {
          const c = value!;
          if (s.kind === "push") o.parts.push(c);
          else {
            if (s.at > o.parts.length) throw new Invalid("insert past the end");
            o.parts.splice(s.at, 0, c);
          }
        }
        return;
      }
    }
  }

  switch(s: Stmt & { op: "switch" }): Flow {
    this.hoist(s.e);
    const lent = s.e.op === "field" || s.e.op === "item" || s.e.op === "index" || (s.e.op === "var" && s.e.ref);
    const isPlace = lent || s.e.op === "var";
    const value = isPlace ? undefined : this.cell(s.e.ty, this.eval(s.e));
    return this.within(() => {
      if (value) this.scope.push(value);
      const subject = value ?? this.place(s.e);
      const o = this.objOf(subject);
      const arm = s.arms.find((a) => a.i === o.tag);
      if (!arm) {
        if (!s.default) throw new Invalid("no arm");
        return this.block(s.default);
      }
      const takes = !lent && arm.names.some((n, i) => n !== "_" && owned(o.parts[i]!.ty));
      return this.within(() => {
        if (takes) subject.v = undefined;
        arm.names.forEach((n, i) => {
          if (takes) this.scope.push(o.parts[i]!);
          if (n !== "_") this.frame.vars.set(n, o.parts[i]!);
        });
        return this.block(arm.body);
      });
    });
  }
}

function arith(ty: Int, sign: string, a: bigint, b: bigint): bigint {
  switch (sign) {
    case "+": return wrap(ty, a + b);
    case "-": return wrap(ty, a - b);
    case "*": return wrap(ty, a * b);
    case "&": return wrap(ty, a & b);
    case "|": return wrap(ty, a | b);
    case "^": return wrap(ty, a ^ b);
    case "/":
    case "%":
      if (b === 0n) throw new Panic("division by zero");
      // The one quotient that does not fit.
      if (b === -1n && a === -(1n << BigInt(ty.bits - 1))) throw new Invalid("overflow in a division");
      return wrap(ty, sign === "/" ? a / b : a % b);
    case "<<":
    case ">>": {
      if (b < 0n) throw new Invalid("a negative shift count");
      if (sign === "<<") return b >= BigInt(ty.bits) ? 0n : wrap(ty, a << b);
      return a >> (b > 64n ? 64n : b);
    }
  }
  throw new Invalid(`no operator ${sign}`);
}

/** The variables of a closure in front of those of the function around it. */
class OverlayMap extends Map<string, Cell> {
  constructor(readonly outer: Map<string, Cell>, own: Map<string, Cell>) {
    super(own);
  }
  override get(k: string): Cell | undefined {
    return super.get(k) ?? this.outer.get(k);
  }
}
