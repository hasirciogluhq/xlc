// Writes a program tree as xlang source.
import type { Expr, Fn, Place, Program, Stmt } from "./ir";
import { fieldsOf, type Rec, show, type Ty } from "./types";

/**
 * What every program starts with. `Tok` counts its objects: `made` numbers them and `state` says
 * which are alive, so a second drop, a drop of an object nobody made and a use after the drop print
 * a line that starts with BAD, which no expected output holds.
 */
const PRELUDE = `from "std" import print, panic, Option, Result, Vec
global made: i32 = 0
global live: i32 = 0
global state: [u8; 4096]
class Tok {
    id: i32
    n: i32
    fn drop(self) {
        if self.id == 0 { return }
        if self.id < 0 || self.id >= 4096 || state[self.id] != 1 {
            print("BAD drop {}\\n", self.id)
            return
        }
        state[self.id] = 2
        live -= 1
        print("d{}\\n", self.id)
    }
}
@noinline fn tok(n: i32) -> Tok {
    made += 1
    live += 1
    state[made] = 1
    print("m{} {}\\n", made, n)
    local t = Tok()
    t.id = made
    t.n = n
    return t
}
@noinline fn look(t: *Tok) -> i32 {
    if t.id < 0 || t.id >= 4096 || (t.id > 0 && state[t.id] != 1) { print("BAD look {}\\n", t.id) }
    print("l{} {}\\n", t.id, t.n)
    return t.n
}
@noinline fn tick(n: i32) -> i32 {
    print("t{}\\n", n)
    return n
}
@noinline fn boom(n: i32) -> i32 {
    print("b{}\\n", n)
    if n % 2 != 0 { panic("boom") }
    return n
}
fn same<T>(v: T) -> T { return v }
fn pick<T>(c: bool, a: T, b: T) -> T {
    if c { return a }
    return b
}
fn apply<F>(f: F, x: i32) { f(x) }
fn applyTo<F, R>(f: F, x: i32, r: *R) -> R { return f(x) }
`;

const place = (p: Place): string => {
  switch (p.op) {
    case "var": return p.ref ? `(*${p.name})` : p.name;
    case "field": return `${base(p.of)}.${p.name}`;
    case "item": return `${base(p.of)}.${p.i}`;
    case "index":
      return p.of.ty.k === "vec" ? `(*${base(p.of)}.get(${expr(p.at)} as usize))` : `${base(p.of)}[${expr(p.at)} as usize]`;
  }
};

/** An operand in front of a `.`: a reference needs no star there. */
const base = (e: Expr): string => {
  if (e.op === "var" && e.ref && e.ty.k !== "array" && e.ty.k !== "tuple") return e.name;
  if (e.op === "try") return `${expr(e.a)}?`;
  return expr(e);
};

/** The address of a place or of a temporary. */
export const address = (e: Expr): string => (e.op === "var" && e.ref ? e.name : `&${base(e)}`);

const list = (es: Expr[]): string => es.map(expr).join(", ");

const enumName = (t: Ty): string => (t.k === "enum" ? (t.std ?? t.name) : "?");

function expr(e: Expr): string {
  switch (e.op) {
    case "var":
    case "field":
    case "item":
    case "index": return place(e);
    case "int": {
      const text = e.bare || show(e.ty) === "i32" ? e.v : `${e.v} as ${show(e.ty)}`;
      return /^\d+$/.test(text) ? text : `(${text})`;
    }
    case "bool": return String(e.v);
    case "bin": return `(${expr(e.a)} ${e.sign} ${expr(e.b)})`;
    case "un": return `(${e.sign}${expr(e.a)})`;
    case "cast": return `(${expr(e.a)} as ${show(e.ty)})`;
    case "cond": return `(${expr(e.c)} ? ${expr(e.a)} : ${expr(e.b)})`;
    case "try": return `(${expr(e.a)}?)`;
    case "tok": return `tok(${expr(e.n)})`;
    case "tick": return `tick(${expr(e.a)})`;
    case "look": return `look(${address(e.a)})`;
    case "boom": return `boom(${expr(e.a)})`;
    case "rec": return record(e.ty as Rec, e.args, e.order);
    case "tuple": return `(${list(e.args)})`;
    case "array": return `[${list(e.args)}]`;
    case "vec": return `${show(e.ty)}()`;
    case "variant": {
      const name = `${enumName(e.ty)}.${e.ty.k === "enum" ? e.ty.variants[e.i]!.name : "?"}`;
      return e.args.length > 0 ? `${name}(${list(e.args)})` : name;
    }
    case "call": {
      const args = e.args.map((a) => (a.op === "un" && a.sign === "&" ? address(a.a) : expr(a)));
      if (!e.method) return `${e.fn}(${args.join(", ")})`;
      const self = e.args[0]!;
      return `${base(self.op === "un" && self.sign === "&" ? self.a : self)}.${e.fn}(${args.slice(1).join(", ")})`;
    }
    case "same": return `same(${expr(e.a)})`;
    case "pick": return `pick(${list([e.c, e.a, e.b])})`;
    case "unwrapOr": return `${base(e.a)}.unwrapOr(${expr(e.b)})`;
    case "closure": return e.generic ? `applyTo(${e.name}, ${expr(e.arg)}, nil as *${show(e.ty)})` : `${e.name}(${expr(e.arg)})`;
    case "lambda": return `applyTo(${closure(e.param, e.ty, e.body)}, ${expr(e.arg)}, nil as *${show(e.ty)})`;
    case "virtual": return e.base ? `(${address(e.a)} as *${e.base}).kind()` : `${base(e.a)}.kind()`;
  }
}

function record(r: Rec, args: Expr[], order: number[]): string {
  const fields = fieldsOf(r);
  if (r.isClass) return `${r.name}(${list(args)})`;
  return `${r.name} { ${args.map((a, i) => `${fields[order[i]!]!.name}: ${expr(a)}`).join(", ")} }`;
}

let depth = 0;
/** The expression in front of the `{` of a statement, where a struct literal needs parentheses. */
const head = (e: Expr): string => {
  const text = expr(e);
  return /[\w>] \{ /.test(text) && !text.startsWith("(") ? `(${text})` : text;
};
const pad = (): string => "    ".repeat(depth);

function block(body: Stmt[]): string {
  if (body.length === 0) return "{ }";
  depth++;
  const text = body.map((s) => `${pad()}${stmt(s)}\n`).join("");
  depth--;
  return `{\n${text}${pad()}}`;
}

const closure = (param: string, ty: Ty | undefined, body: Stmt[]): string =>
  `|${param}: i32|${ty ? ` -> ${show(ty)}` : ""} ${block(body)}`;

/** A statement; the caller writes the indentation in front of it. */
function stmt(s: Stmt): string {
  switch (s.op) {
    case "local": return `local ${s.name}${s.typed ? `: ${show(s.e.ty)}` : ""} = ${expr(s.e)}`;
    case "zero": return `local ${s.name}: ${show(s.type)}`;
    case "destructure": return `local (${s.names.join(", ")}) = ${expr(s.e)}`;
    case "ref": return `local ${s.name} = ${address(s.e)}`;
    case "assign": return `${target(s.to)} = ${expr(s.e)}`;
    case "update": return `${target(s.to)} ${s.sign}= ${expr(s.e)}`;
    case "expr": return expr(s.e);
    case "say": return `print("v{}\\n", ${expr(s.e)}${s.e.ty.k === "bool" ? " ? 1 : 0" : ""})`;
    case "if": {
      const chain = s.else?.length === 1 && s.else[0]!.op === "if";
      return `if ${head(s.c)} ${block(s.then)}${s.else ? ` else ${chain ? stmt(s.else[0]!) : block(s.else)}` : ""}`;
    }
    case "count": {
      const label = s.label ? `${s.label}: ` : "";
      if (s.form === "range") return `${label}for ${s.name} in 0..${s.n} ${block(s.body)}`;
      if (s.form === "c") return `${label}for local ${s.name} = 0; ${s.name} < ${s.n}; ${s.name}++ ${block(s.body)}`;
      depth++;
      const step = `${pad()}${s.name} += 1\n`;
      depth--;
      const body = s.body.length > 0 ? block(s.body).replace("{\n", `{\n${step}`) : `{\n${step}${pad()}}`;
      const start = `local ${s.name} = -1\n${pad()}${label}`;
      return s.form === "while" ? `${start}while ${s.name} < ${s.n - 1} ${body}` : `${start}do ${body} while ${s.name} < ${s.n - 1}`;
    }
    case "each": {
      const label = s.label ? `${s.label}: ` : "";
      const over = s.over.op === "var" && s.over.ref && s.over.ty.k === "vec" ? s.over.name : head(s.over);
      if (!s.index) return `${label}for ${s.name} in ${over} ${block(s.body)}`;
      depth++;
      const first = `${pad()}local ${s.index} = ${s.index}u as i32\n`;
      depth--;
      const body = s.body.length > 0 ? block(s.body).replace("{\n", `{\n${first}`) : `{\n${first}${pad()}}`;
      return `${label}for ${s.name}, ${s.index}u in ${over} ${body}`;
    }
    case "switch": {
      const e = s.e.ty.k === "enum" ? s.e.ty : undefined;
      const arms = s.arms.map((a) => {
        const names = a.names.length > 0 ? `(${a.names.join(", ")})` : "";
        return `case ${enumName(s.e.ty)}.${e?.variants[a.i]!.name}${names} `;
      });
      return armBlock(head(s.e), arms, s.arms.map((a) => a.body), s.default);
    }
    case "match": return armBlock(head(s.e), s.arms.map((a) => `case ${a.v} `), s.arms.map((a) => a.body), s.default);
    case "block": return block(s.body);
    case "return": return s.e ? `return ${expr(s.e)}` : "return";
    case "break":
    case "continue": return s.label ? `${s.op} ${s.label}` : s.op;
    case "try": return `try ${block(s.body)} catch ${block([{ op: "expr", e: { op: "tick", a: { op: "int", v: "-1", ty: s0 }, ty: s0 } }, ...s.catch])}`;
    case "defer": return `defer ${expr(s.e)}`;
    case "closure": return `local ${s.name} = ${closure(s.param, s.result, s.body)}`;
    case "heap": {
      const made = `local ${s.name} = new ${expr(s.e)}\n${pad()}`;
      const kill = s.as ? `local ${s.name}b = ${s.name} as *${s.as}\n${pad()}    defer delete ${s.name}b` : `defer delete ${s.name}`;
      const body = s.body.length > 0 ? block(s.body) : `{\n${pad()}}`;
      return made + body.replace("{\n", `{\n${pad()}    ${kill}\n`);
    }
    case "vecop": {
      const v = s.vec.op === "var" && s.vec.ref ? s.vec.name : place(s.vec);
      if (s.kind === "push") return `${v}.push(${expr(s.e!)})`;
      if (s.kind === "insert") return `${v}.insert(${s.at}, ${expr(s.e!)})`;
      if (s.kind === "truncate") return `${v}.truncate(${s.at})`;
      if (s.kind === "swap") return `${v}.reverse()`;
      return `${v}.clear()`;
    }
  }
}
const s0: Ty = { k: "int", name: "i32", bits: 32, signed: true };

/** A place in front of `=`: a statement does not start with `(` or `*` after a line break that could continue. */
const target = (p: Place): string => (p.op === "var" && p.ref ? `*${p.name}` : place(p));

function armBlock(subject: string, heads: string[], bodies: Stmt[][], other: Stmt[] | undefined): string {
  depth++;
  const arms = heads.map((h, i) => `${pad()}${h}${block(bodies[i]!)}\n`).join("");
  const rest = other ? `${pad()}default ${block(other)}\n` : "";
  depth--;
  return `switch ${subject} {\n${arms}${rest}${pad()}}`;
}

function declareRec(r: Rec): string {
  const head = r.generic ? undefined : `${r.isClass ? "class" : "struct"} ${r.name}`;
  if (!head) return "";
  const fields = r.fields.map((f) => `    ${f.name}: ${show(f.ty)}\n`).join("");
  if (!r.isClass) return `${head} {\n${fields}}\n`;
  const inherited = r.base ? fieldsOf(r.base) : [];
  const params = [...inherited, ...r.fields].map((f) => `${f.name}: ${show(f.ty)}`).join(", ");
  const up = r.base ? `        super.init(${inherited.map((f) => f.name).join(", ")})\n` : "";
  const sets = r.fields.map((f) => `        self.${f.name} = ${f.name}\n`).join("");
  const tag = r.name.slice(1);
  return (
    `${head}${r.base ? ` : ${r.base.name}` : ""} {\n${fields}    fn init(self, ${params}) {\n${up}${sets}    }\n` +
    `    ${r.base ? "override" : "virtual"} fn kind(self) -> i32 { return ${tag} }\n    fn drop(self) { print("x${tag}\\n") }\n}\n`
  );
}

function declareFn(f: Fn): string {
  const params = f.params.map((p) => `${p.name}: ${p.ref ? "*" : ""}${show(p.ty)}`);
  const ret = f.ret ? ` -> ${show(f.ret)}` : "";
  if (!f.method) return `fn ${f.name}(${params.join(", ")})${ret} ${block(f.body)}\n`;
  // The receiver keeps its own name in the body, as an alias of `self`.
  const self = f.params[0]!;
  depth++;
  const body = block([...f.body]).replace("{\n", `{\n        local ${self.name} = self\n`);
  depth--;
  const head = [`self: *${show(self.ty)}`, ...params.slice(1)].join(", ");
  return `impl ${show(self.ty)} {\n    fn ${f.name}(${head})${ret} ${f.body.length > 0 ? body : "{ }"}\n}\n`;
}

/** The source of the program. */
export function printProgram(p: Program): string {
  depth = 0;
  const parts = [PRELUDE, "struct Box<T> {\n    v: T\n    k: i32\n}\n"];
  for (const r of p.recs) parts.push(declareRec(r));
  for (const e of p.enums) {
    const vs = e.variants.map((v) => `    ${v.name}${v.tys.length > 0 ? `(${v.tys.map(show).join(", ")})` : ""},\n`);
    parts.push(`enum ${e.name} {\n${vs.join("")}}\n`);
  }
  for (const f of p.fns) parts.push(declareFn(f));
  p.main.forEach((body, i) => parts.push(`fn part${i}() ${block(body)}\n`));
  depth = 1;
  const runs = p.main.map((_, i) => `    try { part${i}() } catch { print("caught\\n") }\n    print("= {}\\n", live)\n`);
  parts.push(`@entry fn main() -> i32 {\n${runs.join("")}    return 0\n}\n`);
  return parts.filter((x) => x !== "").join("\n");
}
