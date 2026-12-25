// The types of a generated program. A type that needs drop is owned by one place at a time; a value
// of any other type is copied.

export interface Int {
  k: "int";
  name: string;
  bits: number;
  signed: boolean;
}
export interface Field {
  name: string;
  ty: Ty;
}
/** A struct, or a class with an `init`, a `drop` and perhaps a base class. */
export interface Rec {
  k: "rec";
  name: string;
  isClass: boolean;
  /** The declared fields; those of the base class are in `base`. */
  fields: Field[];
  base?: Rec;
  /** The type is an instance `name<args>` of a generic struct. */
  generic?: { decl: string; arg: Ty };
}
export interface Enum {
  k: "enum";
  name: string;
  variants: { name: string; tys: Ty[] }[];
  /** An instance of a generic enum: its variants need an expected type. */
  std?: "Option" | "Result";
}
export type Ty =
  | Int
  | Rec
  | Enum
  | { k: "bool" }
  | { k: "tok" }
  | { k: "tuple"; tys: Ty[] }
  | { k: "array"; elem: Ty; n: number }
  | { k: "vec"; elem: Ty };

export const BOOL: Ty = { k: "bool" };
export const TOK: Ty = { k: "tok" };
const int = (name: string, bits: number, signed: boolean): Int => ({ k: "int", name, bits, signed });
export const I32 = int("i32", 32, true);
export const INTS: Int[] = [
  int("i8", 8, true), int("i16", 16, true), I32, int("i64", 64, true),
  int("u8", 8, false), int("u16", 16, false), int("u32", 32, false), int("u64", 64, false),
];

/** The type as the program writes it. */
export function show(t: Ty): string {
  switch (t.k) {
    case "int": return t.name;
    case "bool": return "bool";
    case "tok": return "Tok";
    case "rec": return t.name;
    case "enum": return t.name;
    case "tuple": return `(${t.tys.map(show).join(", ")})`;
    case "array": return `[${show(t.elem)}; ${t.n}]`;
    case "vec": return `Vec<${show(t.elem)}>`;
  }
}

export const same = (a: Ty, b: Ty): boolean => a === b || show(a) === show(b);

export function owned(t: Ty): boolean {
  switch (t.k) {
    case "int":
    case "bool": return false;
    case "tok":
    case "vec": return true;
    case "rec": return t.isClass || t.fields.some((f) => owned(f.ty));
    case "enum": return t.variants.some((v) => v.tys.some(owned));
    case "tuple": return t.tys.some(owned);
    case "array": return owned(t.elem);
  }
}

/** The fields of a record, those of its base class first. */
export const fieldsOf = (r: Rec): Field[] => [...(r.base ? fieldsOf(r.base) : []), ...r.fields];

/** Whether zero bytes are a value of the type whose drop prints nothing. */
export function zeroable(t: Ty): boolean {
  switch (t.k) {
    case "int":
    case "bool":
    case "tok": return true;
    case "rec": return !t.isClass && t.fields.every((f) => zeroable(f.ty));
    case "tuple": return t.tys.every(zeroable);
    case "array": return zeroable(t.elem);
    default: return false;
  }
}

export const optionOf = (t: Ty): Enum => ({
  k: "enum", std: "Option", name: `Option<${show(t)}>`, variants: [{ name: "Some", tys: [t] }, { name: "None", tys: [] }],
});
export const resultOf = (t: Ty): Enum => ({
  k: "enum", std: "Result", name: `Result<${show(t)}, i32>`, variants: [{ name: "Ok", tys: [t] }, { name: "Err", tys: [I32] }],
});

/** The value a `?` gives, or undefined when the type has no failure. */
export const successOf = (t: Ty): Ty | undefined => (t.k === "enum" && t.std ? t.variants[0]!.tys[0] : undefined);
