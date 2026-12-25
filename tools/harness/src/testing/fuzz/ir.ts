// The program tree: what the generator makes, the printer writes, the interpreter runs and the
// reducer cuts down. Every node is plain data, so a tree is copied with structuredClone.
import type { Enum, Rec, Ty } from "./types";

/** A place: something with an address. `var` of a reference names what it points to. */
export type Place =
  | { op: "var"; name: string; ty: Ty; ref: boolean }
  | { op: "field"; of: Expr; name: string; ty: Ty }
  | { op: "item"; of: Expr; i: number; ty: Ty }
  | { op: "index"; of: Expr; at: Expr; ty: Ty };

export type Expr =
  | Place
  | { op: "int"; v: string; ty: Ty; bare?: boolean }
  | { op: "bool"; v: boolean; ty: Ty }
  | { op: "bin"; sign: string; a: Expr; b: Expr; ty: Ty }
  | { op: "un"; sign: string; a: Expr; ty: Ty }
  | { op: "cast"; a: Expr; ty: Ty }
  | { op: "cond"; c: Expr; a: Expr; b: Expr; ty: Ty }
  | { op: "try"; a: Expr; ty: Ty }
  /** `tok(n)`: a new counted object. */
  | { op: "tok"; n: Expr; ty: Ty }
  /** `tick(n)`: prints and gives n. */
  | { op: "tick"; a: Expr; ty: Ty }
  /** `look(&e)`: prints the object and gives its number. */
  | { op: "look"; a: Expr; ty: Ty }
  /** `boom(n)`: panics when n is odd, else gives n. */
  | { op: "boom"; a: Expr; ty: Ty }
  /** `[i]` of `order`: the field each argument is for, in the order written. */
  | { op: "rec"; args: Expr[]; order: number[]; ty: Ty }
  | { op: "tuple"; args: Expr[]; ty: Ty }
  | { op: "array"; args: Expr[]; ty: Ty }
  /** `Vec<T>()`, an empty list. */
  | { op: "vec"; ty: Ty }
  | { op: "variant"; i: number; args: Expr[]; ty: Ty }
  /** A function; a method call when `method`, its first argument the receiver. */
  | { op: "call"; fn: string; args: Expr[]; method: boolean; ty: Ty }
  /** `same(e)`, `pick(c, a, b)`: generic functions. */
  | { op: "same"; a: Expr; ty: Ty }
  | { op: "pick"; c: Expr; a: Expr; b: Expr; ty: Ty }
  | { op: "unwrapOr"; a: Expr; b: Expr; ty: Ty }
  /** A closure called by its name, or passed with its argument to the generic `apply`. */
  | { op: "closure"; name: string; arg: Expr; generic: boolean; ty: Ty }
  /** `apply(|p: i32| -> T { body }, arg)`. */
  | { op: "lambda"; param: string; body: Stmt[]; arg: Expr; ty: Ty }
  /** A virtual method called through a pointer to the base class. */
  | { op: "virtual"; a: Expr; base: string; ty: Ty };

export type Stmt =
  | { op: "local"; name: string; e: Expr; typed: boolean }
  | { op: "zero"; name: string; type: Ty }
  | { op: "destructure"; names: string[]; e: Expr }
  | { op: "ref"; name: string; e: Expr }
  | { op: "assign"; to: Place; e: Expr }
  | { op: "update"; to: Place; sign: string; e: Expr }
  | { op: "expr"; e: Expr }
  | { op: "say"; e: Expr }
  | { op: "if"; c: Expr; then: Stmt[]; else?: Stmt[] }
  /** `name` counts from 0 to n - 1; `form` is how the loop is written. */
  | { op: "count"; name: string; n: number; form: "range" | "while" | "do" | "c"; label?: string; body: Stmt[] }
  | { op: "each"; name: string; index?: string; over: Expr; label?: string; body: Stmt[] }
  | { op: "switch"; e: Expr; arms: Arm[]; default?: Stmt[] }
  | { op: "match"; e: Expr; arms: { v: string; body: Stmt[] }[]; default: Stmt[] }
  | { op: "block"; body: Stmt[] }
  | { op: "return"; e?: Expr }
  | { op: "break"; label?: string }
  | { op: "continue"; label?: string }
  | { op: "try"; body: Stmt[]; catch: Stmt[] }
  | { op: "defer"; e: Expr }
  | { op: "closure"; name: string; param: string; result?: Ty; body: Stmt[] }
  /** `local name = new T(...)`, the body with `name` a reference, and a deferred delete, perhaps as the base class. */
  | { op: "heap"; name: string; e: Expr; as?: string; body: Stmt[] }
  | { op: "vecop"; kind: "push" | "insert" | "clear" | "truncate" | "swap"; vec: Place; at: number; e?: Expr };

export interface Arm {
  i: number;
  /** The name of each payload value, `_` for none. */
  names: string[];
  body: Stmt[];
}

export interface Param {
  name: string;
  ty: Ty;
  ref: boolean;
}
export interface Fn {
  name: string;
  params: Param[];
  ret?: Ty;
  /** A method in an `impl` of the first parameter's type. */
  method: boolean;
  body: Stmt[];
}
export interface Program {
  recs: Rec[];
  enums: Enum[];
  fns: Fn[];
  /** What `main` calls, each in a `try` of its own. */
  main: Stmt[][];
}
