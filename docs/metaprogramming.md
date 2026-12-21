# Metaprogramming

How xlang code writes xlang code: the preprocessor, macros, compile-time calls and attribute
functions. Decided with the user on 2026-12-21.

## The layers

- Preprocessor (src/lang/preprocess): `#if`, `#elif`, `#else`, `#endif`, `#ifdef`, `#ifndef`,
  `#error` over the tokens, before the parser. It does conditional compilation only. `define
  NAME = literal` constants are the values its conditions read. No other feature is added to
  it.
- Macros (src/lang/macro): `define f(x: expr) { ... }`, called `f!(...)`, expanded over the
  tokens after the preprocessor. Hygienic: a `local` of the body is renamed.
- Compile-time calls (src/interp): a call in a `const`, an array length or a global initializer
  runs in the MIR interpreter, in a sandbox (no syscall, asm, `declare fn`, mutable global,
  virtual call), with step and depth limits.
- Attribute functions (src/interp/attribute.xl): `@attribute fn` runs in the same interpreter
  on a declaration and returns source. This is the procedural macro of xlang and the base of
  `@derive`.

Native procedural macros (user code compiled for the host and loaded by the compiler) MUST NOT
be added: they need a host toolchain, run outside the sandbox and are not deterministic.

## Attribute functions

```
@attribute export fn getters(decl: str) -> str { ... }
@attribute export fn named(decl: str, prefix: str, rest: []str) -> str { ... }

@getters
@named(Point, a, "b", key = c)
struct Point {
    @skip
    x: i32
}
```

- The function takes `decl: str`, then one integer, `bool` or `str` parameter per argument of
  the use, then optionally a `[]str` parameter, and returns `str`. It has one overload.
- A `[]str` last parameter takes the remaining arguments, any number of them: an identifier or
  an integer as written, a string without its quotes, `key=value` for a keyed argument.
- A use sits on a struct, class, enum or function. The source returned is appended to the
  using module, which is parsed and analyzed again (src/session/compilation.xl
  `expandAttributes`). Errors in it point into the added text.
- One round: an attribute on a generated item is not expanded.
- An attribute that names no attribute function is left to the rest of the compiler. On a
  field it is only described; that is how a derive is configured per field.
- `--dump-expanded` prints the source each module's attributes generate, in module order, and
  writes nothing else.

### The description

`decl` is text, one fact per line, each line ending in "\n". The first line is the kind and the
name: `struct P`, `class C`, `enum E`, `fn f`. Then, in declaration order:

```
attr NAME ARGS     an attribute of the declaration (after the first line) or of the field above
generic T          a type parameter
field x i32        a field of a struct or class, the type as written
member Red         a member of an enum
value i32          a payload type of the member above
method get         a method of a class
param x i32        a parameter of a function (`param self` for `self`)
returns i32        the return type of a function
```

ARGS of an `attr` line are the arguments, each after one space: an identifier or an integer as
written, a string as an xlang string literal (quoted; `\"`, `\\` and `\n` escaped), `key=value`
for a keyed argument. The generated code is appended to the using module, so a type as written
there names the same type in the generated code.

A change to this format MUST update this section, src/interp/attribute.xl and its tests in the
same change, and the stdlib parser of it (`std/meta`, xl-std repository).

### `@derive`

`@derive(a, b)` is `@a @b`: each argument MUST be an identifier that names an attribute function
in scope, run with no arguments, in the order written. `derive` is the only attribute name the
compiler reads here; what `eq` or `clone` generate is up to the library that defines them
(`std/derive`).

## Plan

- Phase 0 (xlang-docs): document attribute functions, compile-time calls and macros.
- Phase 1 (here, done): `attr` lines, `[]str` arguments, `@derive`, `--dump-expanded`.
- Phase 2 (xl-std): `std/meta` (the description parsed into records, a source builder) and
  `std/derive` (`eq`, `clone`, `debug`, `hash`, `default`).
- Phase 3: `macro` in place of `define` for macros, so `define` means a constant only; a
  variadic last macro parameter (`items: expr...`) and a splice loop over it.
- Phase 4: rounds of attribute expansion (limit 8); attribute calls cached in units and the
  incremental build, keyed by the function's deep hash, the description and the arguments.
- Phase 5: function-like compile-time macros (`@macro fn sql(input: str) -> str`, called
  `sql!(...)`); attribute expansion of several modules on several threads, joined in module
  order so the output does not depend on `-j`.

Not planned: Zig-style `comptime` parameters and type-returning functions (a second generics
system beside the monomorphized one); `macro_rules!`-style pattern arms.
