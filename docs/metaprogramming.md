# Metaprogramming

How xlang code writes xlang code: the preprocessor, macros, compile-time calls, attribute
functions and function macros. Decided with the user on 2026-12-21.

## The layers

- Preprocessor (src/lang/preprocess): `#if`, `#elif`, `#else`, `#endif`, `#ifdef`, `#ifndef`,
  `#error` over the tokens, before the parser. It does conditional compilation only. `define
  NAME = literal` constants are the values its conditions read. No other feature is added to
  it.
- Macros (src/lang/macro): `macro f(x: expr) { ... }`, called `f!(...)`, expanded over the
  tokens after the preprocessor. Hygienic: a `local` of the body is renamed.
- Compile-time calls (src/interp): a call in a `const`, an array length or a global initializer
  runs in the MIR interpreter, in a sandbox (no syscall, asm, `declare fn`, mutable global,
  virtual call), with step and depth limits.
- Attribute functions (src/interp/attribute.xl): `@attribute fn` runs in the same interpreter
  on a declaration and returns source; src/interp/arguments.xl binds the arguments of a use. This is the procedural macro of xlang and the base of
  `@derive`.
- Function macros (the same file): `@macro fn f(input: str) -> str`, called `f!(...)`, runs there
  too, on the text of its arguments.

A **meta function** is a function the compiler runs while it compiles: a `@macro fn` or an
`@attribute fn`. The marks `@macro` and `@attribute` take no argument; one is E0784.

Native procedural macros (user code compiled for the host and loaded by the compiler) MUST NOT
be added: they need a host toolchain, run outside the sandbox and are not deterministic.

## Macros

```
macro max(a: expr, b: expr) { a > b ? a : b }

macro sum(items: expr...) { 0 for x in items... { + x } }

macro log(level: expr, items: expr...) {
    for x, i in items... {
        local text = show(x)
        write(level, i, text)
    }
}

macro forward(f: ident, args: expr...) { f(args...) }
```

- A parameter is `name: kind`, the kind one of `expr`, `type`, `ident`, `block` and `items`. An
  `expr` argument of several tokens stays one operand.
- `macro` is no keyword: it starts a definition only when a name follows on the same line.
  `define name(...) { ... }` is still accepted for the stdlib, which has one; new code MUST NOT
  use it.
- `export macro` makes it importable. An importer gets every exported macro of a module it
  imports.
- The last parameter MAY be variadic, `items: kind...`: it takes the arguments left over, also
  none. In the body it is used in two ways only:
  - `items...` is all of its arguments, separated by commas. With no argument the comma next to
    it goes too: `f(1, items...)` is `f(1)`.
  - `for x in items... { tokens }` is a splice loop: the tokens once per argument, with `x` the
    argument. `for x, i in items...` also gives its number from 0, an integer literal. It is no
    loop of the program, so it stands anywhere in the body: between statements, items or fields,
    or inside an expression. A `local` in it is fresh in every round.
- A call that names neither a macro nor an `@macro fn` in scope is E0004.
- The name of a macro (`macro`, `define name(...)` or `@macro fn`) in any other place than `name!(...)` is
  E0803: a call without `!`, a value, a type, the target of a function alias. So an `@macro fn` is never
  called as a function, also not by another one. A local or a parameter of the name hides the macro.

## Function macros

```
@macro export fn sql(input: str) -> str { ... }

local q = sql!(SELECT name FROM users WHERE id = 3)
```

- The function takes the input as its one parameter `str` and returns the source that replaces
  the call: an expression, statements or items, by the place of the call. In an expression the
  result is one operand.
- `input` is the text of the tokens between the parentheses (src/lang/macro/render.xl): each
  token as written, a line break where a token starts a line, nothing between two tokens that
  touch, else one space. A comment is not in it, and a macro call in it is not expanded. What
  is written there MUST be xlang tokens with balanced brackets.
- Two calls of one macro with the same input in a module run once.
- The call is by the plain name, not `ns.name!(...)`. A `macro` of the same name comes first.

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

- The function takes `decl: str`, then integer, `bool` or `str` parameters, then optionally a
  `[]str` parameter, and returns `str`. It has one overload.
- The arguments of a use are bound to the parameters after `decl`, which the compiler fills and
  which cannot be named:
  - `key = value` goes to the parameter of that name, in any order. A value without a key goes to
    the parameter at its index and MUST NOT follow one with a key.
  - Every parameter needs one value that fits its type: an integer in the range of an integer
    type, `true` or `false` for a `bool`, a string or an identifier for a `str`. One with a default
    value (docs/classes.md), `level: i64 = 1`, takes that when no argument is for it; it MAY stand
    before the last `[]str`.
  - An unknown key, a parameter given twice and a missing one are E0784.
  - A last `[]str` parameter takes what is left, any number of arguments in the order written: the
    values past the other parameters and the keys that name no parameter. Each is a text: an
    identifier or an integer as written, a string without its quotes, `key=value` for a keyed
    argument. The parameter itself cannot be named.
- A keyword MAY be an argument or a key: `@field(1, default = 3)`.
- A use sits on a struct, class, enum or function. The source returned is appended to the
  using module, which is parsed and analyzed again. Errors in it point into the added text.
- An attribute that names no attribute function is left to the rest of the compiler. On a
  field it is only described; that is how a derive is configured per field.
- An attribute that nothing reads (`@inlin`) is W0777. The other attributes of a declaration that
  uses an attribute function or `@derive`, and those of its fields, are described to that function
  and are not checked. A new builtin attribute MUST be added to `BUILTIN_ATTRIBUTES` in
  src/interp/attribute.xl.

### The description

`decl` is text, one fact per line, each line ending in "\n". The first line is the kind and the
name: `struct P`, `class C`, `enum E`, `fn f`. Then, in declaration order:

```
attr NAME ARGS     an attribute of the declaration (after the first line) or of the field above
generic T          a type parameter
base Root          the base class of a class, the path as written (`Root`, `lib.Root`)
field x i32        a field of a struct or class, the type as written (`Vec<String>`)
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

A class with a base class has one `base` line, after the `generic` lines. A base takes no type
arguments where it is written: a generic base is named through an alias (`type IntCell =
Cell<i32>`, `class C : IntCell`), and the line names the alias. The `field` lines hold only the
class's own fields; those of the base are not described. A parser skips a line it does not know.

A change to this format MUST update this section, src/interp/attribute.xl and its tests in the
same change, and the stdlib parser of it (`std/meta`, xl-std repository).

### `@derive`

`@derive(a, b)` is `@a @b`: each argument MUST be an identifier that names an attribute function
in scope, run with no arguments, in the order written. `derive` is the only attribute name the
compiler reads here; what `eq` or `clone` generate is up to the library that defines them
(`std/derive`).

## Expansion

src/session/compilation.xl `expandModules` runs the attribute functions and the function macros.

- Rounds: what is generated MAY use attributes and macros again. A round runs the function
  macros a module calls, or, when none waits, its attribute functions, so a description never
  holds an unexpanded macro. Generated code that still needs a round after 8 is E0784. The
  attributes of a declaration run once.
- Order: a module waits for the modules it imports. The modules that wait for none are expanded
  together, on the threads of `-j`, and joined in module order. What the functions call is lowered
  on one thread. The result and the diagnostics do not depend on `-j`.
- Kept results: a unit built with `--previous` and a build with `--incremental` take what the
  last build generated instead of running the function, while the code it can reach, its
  arguments and the description or input are the same (docs/units.md "Expansions").
- `--dump-expanded` prints the source generated for each module, in module order, and writes
  nothing else.
- A module that is compiled from source cannot import by name what an attribute function or a
  function macro generates in another module (E0711): imports are bound before the expansion.

## Not planned

What is left to build is in docs/plan.md. Not planned: Zig-style `comptime` parameters and
type-returning functions (a second generics system beside the monomorphized one);
`macro_rules!`-style pattern arms.
