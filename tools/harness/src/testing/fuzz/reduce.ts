// Cuts a failing program down: tries smaller trees and keeps each one that still fails the same way.
// A cut may break the program; the interpreter or the compiler then refuses it and it is not kept.
import type { Expr, Program, Stmt } from "./ir";
import { I32, same, type Ty } from "./types";

type Tree = Record<string, unknown> | unknown[];
type Path = (string | number)[];
/** A smaller program, or undefined when the edit no longer fits the tree. */
type Edit = (p: Program) => Program | undefined;

const at = (root: unknown, path: Path): unknown => path.reduce<unknown>((x, k) => (x as Record<string | number, unknown> | undefined)?.[k], root);

/** A copy with the value at the path, or undefined when an edit before this one took the path away. */
function put(p: Program, path: Path, value: unknown): Program | undefined {
  const copy = structuredClone(p);
  const parent = at(copy, path.slice(0, -1));
  if (typeof parent !== "object" || parent === null) return undefined;
  (parent as Record<string | number, unknown>)[path.at(-1)!] = value;
  return copy;
}

const isStmts = (key: string | number, v: unknown): v is Stmt[] => Array.isArray(v) && ["body", "then", "else", "default", "catch"].includes(String(key));
const isExpr = (v: unknown): v is Expr => typeof v === "object" && v !== null && "op" in v && "ty" in v;

/** The simplest values of a type. */
function simplest(ty: Ty): Expr[] {
  switch (ty.k) {
    case "int": return [{ op: "int", v: "1", ty }, { op: "int", v: "0", ty }];
    case "bool": return [{ op: "bool", v: true, ty }, { op: "bool", v: false, ty }];
    case "tok": return [{ op: "tok", n: { op: "int", v: "1", ty: I32 }, ty }];
    case "vec": return [{ op: "vec", ty }];
    case "enum": return ty.variants.flatMap((v, i): Expr[] => (v.tys.length === 0 ? [{ op: "variant", i, args: [], ty }] : []));
    default: return [];
  }
}

/** The statement lists inside a statement. */
const bodies = (s: Stmt): Stmt[][] =>
  Object.entries(s).flatMap(([k, v]): Stmt[][] => (isStmts(k, v) ? [v] : k === "arms" ? (v as { body: Stmt[] }[]).map((a) => a.body) : []));

/** Every sub-expression of an expression, closest first. */
function inner(e: Expr): Expr[] {
  const direct = Object.values(e).flatMap((v): Expr[] => (isExpr(v) ? [v] : Array.isArray(v) ? v.filter(isExpr) : []));
  return [...direct, ...direct.flatMap(inner)];
}

function edits(p: Program): Edit[] {
  const lists: { path: Path; n: number }[] = [];
  const stmts: Path[] = [];
  const exprs: Path[] = [];
  const walk = (v: unknown, path: Path): void => {
    if (typeof v !== "object" || v === null) return;
    const key = path.at(-1) ?? "";
    if (path[0] === "main" && path.length === 2) lists.push({ path, n: (v as Stmt[]).length });
    else if (isStmts(key, v)) lists.push({ path, n: v.length });
    if (isExpr(v)) exprs.push(path);
    else if ("op" in v) stmts.push(path);
    for (const k of Object.keys(v as Tree)) {
      if (k !== "ty" && k !== "type" && k !== "result") walk((v as Record<string, unknown>)[k], Array.isArray(v) ? [...path, Number(k)] : [...path, k]);
    }
  };
  walk(p.main, ["main"]);
  walk(p.fns, ["fns"]);

  const out: Edit[] = [];
  const cut = (path: Path, from: number, n: number): Edit => (q) => {
    const list = at(q, path);
    if (!Array.isArray(list) || from + n > list.length) return undefined;
    return put(q, path, [...list.slice(0, from), ...list.slice(from + n)]);
  };
  // Whole parts first, then ever smaller runs of statements.
  for (const key of ["main", "fns", "recs", "enums"] as const) for (let i = p[key].length - 1; i >= 0; i--) out.push(cut([key], i, 1));
  for (let size = 8; size >= 1; size = size >> 1) {
    for (const { path, n } of lists) for (let from = n - size; from >= 0; from -= size) out.push(cut(path, from, size));
  }
  // A statement becomes the statements inside it.
  for (const path of stmts) {
    const s = at(p, path) as Stmt;
    for (let i = 0; i < bodies(s).length; i++) {
      out.push((q) => {
        const old = at(q, path) as Stmt | undefined;
        const list = at(q, path.slice(0, -1));
        const body = old && bodies(old)[i];
        if (!body || !Array.isArray(list)) return undefined;
        const k = path.at(-1) as number;
        return put(q, path.slice(0, -1), [...list.slice(0, k), ...body, ...list.slice(k + 1)]);
      });
    }
    if (s.op === "switch" || s.op === "match") {
      for (let i = s.arms.length - 1; i >= 0; i--) out.push(cut([...path, "arms"], i, 1));
    }
    if (s.op === "if" && s.else) out.push((q) => put(q, [...path, "else"], undefined));
    if (s.op === "switch" && !s.default) out.push((q) => put(q, [...path, "default"], []));
    if (s.op === "count" && s.form !== "range") out.push((q) => put(q, [...path, "form"], "range"));
    if (s.op === "count" && s.n > 1) out.push((q) => put(q, [...path, "n"], 1));
  }
  // An expression becomes a simple one or a part of itself.
  for (const path of exprs) {
    const e = at(p, path) as Expr;
    const plain = simplest(e.ty);
    const text = JSON.stringify(e);
    if (!plain.some((x) => JSON.stringify(x) === text)) {
      for (const x of plain) out.push((q) => (isExpr(at(q, path)) ? put(q, path, x) : undefined));
    }
    inner(e).forEach((x) => {
      if (same(x.ty, e.ty)) out.push((q) => (isExpr(at(q, path)) ? put(q, path, x) : undefined));
    });
  }
  // A parameter and its arguments, a result nobody needs.
  p.fns.forEach((f, i) => {
    f.params.forEach((_, k) => out.push((q) => dropParam(q, i, k)));
    if (f.method) out.push((q) => plainFn(q, i));
  });
  return out;
}

function eachCall(p: Program, name: string, f: (e: Expr & { op: "call" }) => void): void {
  const walk = (v: unknown): void => {
    if (typeof v !== "object" || v === null) return;
    if (isExpr(v) && v.op === "call" && v.fn === name) f(v);
    Object.values(v).forEach(walk);
  };
  walk(p.main);
  walk(p.fns);
}

function dropParam(p: Program, i: number, k: number): Program | undefined {
  const q = structuredClone(p);
  const f = q.fns[i];
  if (!f?.params[k] || (f.method && k === 0)) return undefined;
  f.params.splice(k, 1);
  eachCall(q, f.name, (e) => e.args.splice(k, 1));
  return q;
}

function plainFn(p: Program, i: number): Program | undefined {
  const q = structuredClone(p);
  const f = q.fns[i];
  if (!f) return undefined;
  f.method = false;
  eachCall(q, f.name, (e) => (e.method = false));
  return q;
}

const weight = (p: Program): number => JSON.stringify(p, (k, v) => (k === "ty" ? undefined : v)).length;

/** The smallest program found that `fails` still holds for; `jobs` candidates are tried at a time. */
export async function reduce(start: Program, fails: (p: Program) => Promise<boolean>, jobs: number, deadline: number): Promise<Program> {
  let best = start;
  for (;;) {
    const before = weight(best);
    const todo = edits(best);
    let i = 0;
    while (i < todo.length && Date.now() < deadline) {
      const batch: { q: Program; next: number }[] = [];
      while (batch.length < jobs && i < todo.length) {
        const q = todo[i++]!(best);
        if (q && weight(q) < weight(best)) batch.push({ q, next: i });
      }
      const results = await Promise.all(batch.map((b) => fails(b.q)));
      const hit = results.indexOf(true);
      if (hit < 0) continue;
      best = batch[hit]!.q;
      i = batch[hit]!.next;
    }
    if (weight(best) >= before || Date.now() >= deadline) return best;
  }
}

