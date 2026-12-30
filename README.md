# xlc

`xlc` is the compiler of the [xlang](https://github.com/hasirciogluhq/xlang) language. It is one
command, like `clang++`: it reads source, writes an object, library, executable or C header, and
exits. It does not run programs, manage packages or know a standard library; tools built on top of
it (the `xl` CLI) do that and call `xlc`.

`xlc` is self-hosted: it is written in xlang and builds itself. Every stage is its own xlang
code: the code generators of every CPU (`src/codegen/`), the object writers and the linker
(`src/link/`). No external compiler, assembler or linker runs.

| `--target` | OS | Object | Status |
| --- | --- | --- | --- |
| `aarch64-apple-darwin` (default on a Mac) | macOS | Mach-O | built and run |
| `aarch64-unknown-linux-gnu`, `aarch64-unknown` | Linux | ELF64 | built and run (static) |
| `armv7-unknown-linux-gnueabihf`, `armv7-unknown` | Linux | ELF32 | built and run (static) |
| `aarch64-pc-windows-msvc`, `aarch64-windows` | Windows | COFF | built and run |
| `x86_64-apple-darwin` (default on an Intel Mac) | macOS | Mach-O | built and run |
| `x86_64-unknown-linux-gnu`, `x86_64-unknown` | Linux | ELF64 | built and run (static) |
| `x86_64-pc-windows-msvc` | Windows | COFF | built and run |
| `i686-unknown-linux-gnu`, `i686-unknown` | Linux | ELF32 | built and run (static) |
| `i686-pc-windows-msvc` | Windows | COFF | built and run |
| `x86_64-unknown-none`, `aarch64-unknown-none` | none: a kernel or firmware ([docs/bare-metal.md](docs/bare-metal.md)) | ELF64 | built and run (QEMU) |
| `thumbv7m-none-eabi`, `thumbv7em-none-eabi`, `thumbv7em-none-eabihf` | none: Cortex-M3, M4 and M7 (STM32) firmware | ELF32 | built and run (QEMU) |
| `wasm32-wasip1`, `wasm32-unknown-unknown` | WASI; a page ([docs/wasm.md](docs/wasm.md)) | WebAssembly module | built and run (Node) |

A triple without an OS (`aarch64-unknown`) is Linux. `arm64` and `aarch64` name the same CPU;
`x86_64`, `amd64` and `x64` name one, `i386` to `i686` and `x86` the other. macOS has no 32-bit
x86 target.
The facts behind each target and its known gaps are in
[docs/codegen.md](docs/codegen.md).

```
xlc [options] main.xl [prebuilt.o ...] [-o out] [--emit=exe|obj|header|static|shared|driver]
```

| Task | Command |
| --- | --- |
| Executable (default) | `xlc main.xl -o main` |
| Object | `xlc main.xl --emit=obj` |
| Static / shared library, C header | `xlc lib.xl --emit=static\|shared\|header` |
| Windows kernel-mode driver | `xlc driver.xl --emit=driver --target x86_64-pc-windows-msvc -o driver.sys` ([docs/windows-driver.md](docs/windows-driver.md)) |
| Windows C runtime | `--crt=static\|dynamic --sysroot DIR` (an xwin splat or a copy of the kits) |
| Type-check only | `xlc main.xl --check` |
| Prove the `@proof` functions | `xlc main.xl --verify` |
| Check the open files of an editor, tell what a name is and complete it | `xlc --serve` with the options of the build: JSON lines on stdin and stdout ([docs/serve.md](docs/serve.md)) |
| Optimization level | `-O0` (default: cleanups only, no register allocation), `-O1`, `-O2`, `-O3` |
| Dumps | `--dump-ast`, `--dump-expanded`, `--dump-hir`, `--dump-mir[=PASS]`, `--dump-layout[=Type]`, `--print-cfg` |
| Optimizer checks | `--verify-mir` (validate after every pass), `--time-passes` |
| Debug record of a run | `--log[=PATH]`: every stage with its start and time, the passes, the result, as JSON (default `logs/xlc.json`) |
| Progress | `--progress text` for a person, `--progress json` for a tool: one event a line on stderr, diagnostics included ([docs/progress.md](docs/progress.md)) |
| Threads | `-j N` (`--jobs N`; default: one per CPU); the output is the same for every N |
| Language edition | `--edition 2027-q1-merve` (default: the newest), `--edition ROOT=EDITION` per module root ([docs/editions.md](docs/editions.md)) |
| Explain a diagnostic | `xlc --explain E0501` |

The first `.xl` input is the program root. Every other input is a prebuilt object or library that
is passed to the linker.

## Modules

`import "x"` resolves `x.xl` or `x/index.xl` next to the importing file. Two options connect
libraries, so `xlc` never has to know where one lives:

- `-M NAME=DIR` / `--module-root NAME=DIR`: `import "NAME"` and `import "NAME/sub"` resolve inside
  `DIR`. Modules found this way form the *library group*: their `register(role)` names are
  defaults that the program replaces, and their `@init` functions run first.
- `--import SPEC`: load module `SPEC` although nothing imports it, so its registrations and
  `@init` functions take part in the program.

Compile-time switches are plain definitions: `-DfeatureSched=true`, `-DNAME=VALUE`, `-UNAME`.

```
xlc app.xl -M std=$HOME/.xlang/std --import std -DfeatureDefaultAllocator=true -o app
```

## Operator overloading

An operator is a function named `operator<symbol>`. It is written as `fn <symbol>(...)` in an
inherent `impl T { }` block, or at module level, or in a class body. The parser makes each one a
module-level function, so operators overload by parameter types, can be generic (`impl<T> Pair<T>`)
and are exported like any function.

```
struct Vec2 { x: f32, y: f32 }

impl Vec2 {
    fn +(self: Vec2, other: Vec2) -> Vec2 { return Vec2 { x: self.x + other.x, y: self.y + other.y } }
    fn ==(self: *Vec2, other: *Vec2) -> bool { return self.x == other.x && self.y == other.y }
    fn +=(self: *Vec2, other: Vec2) { self.x += other.x; self.y += other.y }
    fn *(self: Vec2, k: f32) -> Vec2 { return Vec2 { x: self.x * k, y: self.y * k } }
    fn *(k: f32, self: Vec2) -> Vec2 { return self * k }
    fn -(self: Vec2) -> Vec2 { return Vec2 { x: -self.x, y: -self.y } }   // unary: one operand
}
```

In an inherent `impl`, `self: T` names the type of the first operand (`self` alone means `self: T`
by value); the block holds operators only. The operand types decide: `a + b` is the call
`operator+(a, b)` when an operand is a struct or a class, and nothing changes for numbers.

| Source | Calls | When not defined |
| --- | --- | --- |
| `a + b` `- * / % & \| ^ << >>` | `operator+(a, b)` ... | error `E0709` |
| `a == b` | `operator==(&a, &b)` | error `E0709` |
| `a != b` | `operator!=(&a, &b)` | `!(a == b)` |
| `a < b` | `operator<(&a, &b)` | error `E0709` |
| `a > b` `a <= b` `a >= b` | `operator>` `operator<=` `operator>=` | from `<`: `b < a`, `!(b < a)`, `!(a < b)` |
| `-a` `!a` `~a` | `operator-(a)` `operator!(a)` `operator~(a)` | error `E0709` |
| `*a` | `*operator*(a)`: the function returns a pointer, `*a` is the place it addresses | error `E0709` |
| `a[i]` | `operator[](a, i)` | error `E0708` |
| `a[i] = v` | `operator[]=(&a, i, v)` | not assignable (`a[i]` is a value) |
| `a += b` `-= *= /= %= &= \|= ^= <<= >>=` | `operator+=(&a, b)` ... | `a = a + b` |
| `a++` `a--` | `operator++(&a)` `operator--(&a)` | `operator+=(&a, 1)`, then `a = a + 1` |
| `a(x, y)` | `operator()(&a, x, y)` | error `E0709` |

- A comparison (`==` `!=` `<` `<=` `>` `>=`) borrows both operands: every operand parameter is a
  pointer (`fn ==(a: *T, b: *T) -> bool`, or `fn ==(self, other: *T)` in a class), and a
  by-value one is error `E0779`. Comparing never moves or drops a value, so a generic `sort` or
  `contains` compares elements that need drop in place. A temporary operand (`make() == a`) lives
  in a hidden local until the end of the block.
- The operand that is a place is passed by address when the function's first parameter is a
  pointer to the type and none takes it by value (`fn [](self: *Grid, i: usize)`). `+=`, `++`,
  `[]=` and `()` always pass the address, so `self` is `*T` there.
- Lookup: the name in scope, then the module of every struct or class operand, so an operator next
  to its type needs no import. A function that fits the operand count and types is preferred.
- A class with a method of that name uses it, with the class as `self`: `fn +(self, k: i32) -> i32`.
- `&&` and `||` are not overloadable (they do not always evaluate the right side). `=` is not an
  operator.
- An operand lowered only to learn its type is lowered again for the call; a `?` inside it is not
  run twice.

## Closures

```
local add = |a: i32, b: i32| -> i32 { return a + b }
local base = 10
local addBase = |x: i32| x + base            // captures `base`
local twice = apply(|x| x * 2, 4)            // `x: i32` from apply's `fn(i32) -> i32`
local copy = move |x: i32| x + base          // copies `base` instead of borrowing it
```

`|p: T, q| body` (`||` for none); the body is one expression or a block. The return type is
written (`-> R`, then a block), or comes from the `fn(...)` type the closure is used for, or from
the first `return` of the body. A parameter type may be left out only where the context names a
`fn(...)` type: an argument, a typed `local`, a field, a `return`. `local d = |x| x * 2` has no
context and is `E0770`; write `|x: i32|`.

What a closure is depends on what it uses from the function around it:

- **Nothing**: it is a function and its value a `fn(A, B) -> R` pointer. It goes anywhere a function
  pointer goes.
- **Variables of the enclosing function**: it is a struct `__closureN` with one field per captured
  variable, and its function takes a pointer to that struct first. A call `f(x)` is
  `operator()(&f, x)`, so it is called like a function, and a generic parameter takes it
  (`fn apply<F>(f: F, x: i32) -> i32 { return f(x) }`). A `fn(...)` pointer cannot hold it
  (`E0773`), because it has no place for the variables.
- By default a captured variable is **borrowed**: the field is a pointer to it, the closure sees
  later changes and its assignments change the variable. `move` copies the value at the point
  where the closure is written (`E0774` for a type that needs drop). A borrowing closure must not
  outlive the function that made it: returning it, or storing it where the function does not own
  the memory, is `E0767`; passing it to a call is checked only when the callee stores it in a
  global.
- A closure inside a closure captures through the outer one. A name the closure declares itself
  (parameter, `local`, loop variable) shadows the outer variable and is never captured.
- `move` is a keyword only when a `|` follows; `a || b` and `a | b` stay operators.

The closure's function is lowered where the closure is written, inside the body of the function
around it, so the next expression knows its return type.

Diagnostics: `E0770` parameter type unknown, `E0771` wrong parameter count for the `fn(...)` type,
`E0773` captures in a `fn(...)` position, `E0774` `move` of a type that needs drop.

## Ownership

A value that needs drop (a class with a `drop` method, or a struct, tuple, array or payload enum
that holds one) has one owner, which drops it once: [docs/ownership.md](docs/ownership.md).

## String literals and constants

`"""` starts a text of several lines, `r"..."` and `r#"..."#` are raw, and the initializer of a `const` reads
other `const`s and joins strings with `+`: [docs/constants.md](docs/constants.md).

## Patterns

A `case` takes constants, `str`, ranges (`0..10`, `b'a'..=b'z'`) and variants whose payload holds
patterns again (`case E.B(Option.Some(x))`): [docs/patterns.md](docs/patterns.md).

## Thread-local globals and weak names

`@threadLocal global x: T = c` is one variable per thread. `@weak declare fn f()` names something that
may be missing (ELF): [docs/thread-local.md](docs/thread-local.md).

## Methods of structs and iterators

`impl T { fn name(self: *T, ...) }` also holds the methods of a struct (not only operators). Each
becomes the function `T.name`, and `value.name(...)` on a struct calls it: the address of `value`
is passed when `self` is `*T`, the value when it is `T`. `impl<T> Box<T> { }` declares the type
parameter; the parameters are written on the `impl`.

A `static fn` of a class or an `impl T { }` has no `self` and is called on the type
(`T.name(...)`), and `super.init(...)` starts an `init` with a base constructor that takes arguments:
[docs/classes.md](docs/classes.md).

`for x in value` over a struct or class uses two methods the compiler finds by name; it knows no
library type, so a stdlib `Vec` is iterable by having them:

| The type has | Behavior |
| --- | --- |
| `next` only | it is its own iterator; a second `for` over the same variable goes on where the first stopped |
| `iter` and `next` (on what `iter` returns) | every `for` calls `iter` and starts from the beginning |
| both `iter` and `next` on the same type | `iter` wins |
| `iter` only | error `E0776`: nothing to call in the loop |
| neither | error `E0775` |

```
impl<T> Vec<T> { fn iter(self: *Vec<T>) -> VecIter<T> { ... } }
impl<T> VecIter<T> { fn next(self: *VecIter<T>) -> Option<T> { ... } }

for x in v { }          // v.iter(), then iter.next() until it returns None
```

`next` returns an enum with two variants: one carrying the item and one without data (`Some(T)` /
`None`, in either order). The variant without data ends the loop and `x` is the item itself
(`for x, i in v` adds the index). `E0777` when `next` returns anything else (a `Result` has no end).
`x` is the item by value, unlike an array or slice, where it is a pointer to the element.
`for x in p` over a pointer to such a type iterates the pointee. A temporary (`for x in make()`)
lives until the loop ends.

Warnings: `W0770` `next` takes `self` by value (every call works on a copy, the loop never ends);
`W0771` the type has `iter` and `next` and they differ in type: `for` uses `iter`, so the position
`next` keeps is not used.

## Locals without a value

`local x: T` declares `x` and gives it no value. The whole local must be assigned on every path
before it is used:

```
local n: i32
if c { n = 1 } else { n = 2 }
return n
```

`W0772` reports a use that comes first: a read, `&x` or a slice of it, or a store into one field
or element (`x.f = v`, `x[i] = v`). A call that fills the local through `&x` is not an
assignment. When zero is the value meant, it is written: `local p = P { }`,
`local buf: [u8; 64] = [0; 64]`, `local q: *T = nil`. Each local is reported once, at its first
use. The local still holds zero bytes there; the warning will become an error.

## Pointer checks

The analyses follow a pointer local of one function whose address is never taken. They follow a
call through a summary of the callee: a function that deletes its parameter deletes the
argument, and one that stores its parameter in a global or returns it is followed. They do not
follow a copy of the pointer, a pointer held in a field, or a call of a function with no body in
the program, through a function pointer, or virtual.

- `E0785` a dereference (`*p`, `p.f`, `p[i]`) of a pointer that is nil on every path: after
  `p = nil`, or on the branch where `p == nil` holds.
- `E0786` a use through a pointer, or the pointer passed to a call, after `delete p`. `E0787` a
  second `delete p`. When only some paths deleted it (an `if` arm, an earlier iteration of a
  loop) they are the warnings `W0773` and `W0774`: the paths are not told apart by what a branch
  tests.
- `E0788` a `delete` of an address `new` did not return: `&x`, `&x.f`, `&g`, `&p.f`.
- `E0767` an address of the function's frame that leaves it: returned, stored in a global, or
  stored through a pointer into memory the function does not own. It covers a slice of a local
  array, a borrowing closure and a struct that holds such an address in a field. An address
  passed to a function that stores it in a global, or returned from a call that returns its
  argument, is followed; what a callee keeps in other memory is not.
- `W0775` a local that holds the only pointer to an object from `new` on every path to a
  `return`, or when it is assigned over: nothing deleted the object, returned it, stored it or
  passed it to a call that keeps it or may delete it. A call the compiler cannot see into
  counts as one that may.

## Contracts

A function may state what it needs and what it gives, between its signature and its body
(docs/verification.md):

```xlang
fn isqrt(n: u32) -> u32
    requires n < 1000000
    ensures result * result <= n
{
    ...
}
```

- `requires cond` is tested on entry, `ensures cond` at each `return` and at the end of a
  function that returns nothing; in `ensures`, `result` is the returned value and `old(e)` the
  value `e` had on entry (computed on entry; a type with a drop is E0709). Each word may
  repeat; a clause ends at the end of its line or at the `{` of the body. The words are no
  keywords: elsewhere they are plain names.
- A loop takes clauses between its header and its body: `while i < n invariant s <= i
  decreases n - i { ... }`, the same after every `for` header. `invariant cond` is tested
  before each test of the loop condition (after the step of a `for`); `decreases e`, an
  integer, must fall from each head to the next, and a signed one must have been at least 0
  on the head before. A `for x in` clause does not see `x`.
- A class member `invariant cond` (with `self`) is tested on the way out of `init` and of every
  other method but `drop`, after its `ensures`; not on entry, and not in a closure. A field
  may still be named `invariant` (`invariant: i32`).
- `forall i in a..b { cond }` and `exists i in a..b { cond }` (also `a..=b`) are `bool`
  expressions over an integer range, tested in order and stopped at the first answer; an
  empty range gives `true` and `false`. They may appear in any expression.
- `ghost fn` declares a function that only clauses (and other ghost functions) may call; a
  call elsewhere is E0789. With `--contracts off` no clause calls it, so it is not linked.
- A clause that fails calls the registered `panic` with `contract failed: requires n < 1000000
  (file:line:column)`. In a program with no `panic` registered, nothing is tested.
- `--contracts off` lowers no test; `--contracts check` is the default.

## Proofs

`xlc main.xl --verify` proves for every input what a test checks for one, and builds nothing
(docs/verification.md):

```xlang
@proof fn midIsBetween() {
    local a = __builtin_any<u32>()
    local b = __builtin_any<u32>()
    assume(a <= b)
    local m = a + (b - a) / 2
    assert!(a <= m && m <= b)
}
```

It proves that no `panic` is called, no integer overflows, and no memory is used wrongly, in each
`@proof fn` and each function whose `ensures` can be proved on its own. A failure is an error with the
values that cause it. Floats are proved as the CPU computes them, rounding included, and a `declare fn`
by the clauses it is given. `--unwind N` limits loops without an `invariant`, `--solver-conflicts N` the
solver, and `--emit=smt2` writes what it cannot decide for an SMT solver.

## Inline tests

A test sits next to the code it tests (docs/tests.md):

```xlang
fn add(a: i32, b: i32) -> i32 { return a + b }

@test fn addWorks() {
    assert!(add(1, 2) == 3)
}
```

- `@test fn name()`: module level, no generics, no parameters, no return type; else E0790. It
  may be private and call private functions.
- `xlc --test` builds a test program: each module of the program's own hands its tests to the
  function registered for role `test` (`fn(name: *u8, site: *u8, body: fn())`), and the entry
  is the function registered for role `testMain` (`fn(argc: i32, argv: **u8) -> i32`); the
  program's own `@entry` is not called. std/testing registers both; E0791 when one is missing.
- The builtin definition `test` is true under `--test`: `#if test` keeps code for the test
  build. An ordinary build does not link the tests: nothing calls them.

## Build

The repository needs only [Bun](https://bun.sh) and git. The harness (`tools/harness`,
[docs/harness.md](docs/harness.md)) fetches the released `xlc` and the stdlib that
`tools/harness/toolchain.json` pins into `build/harness/`, builds the compiler and runs the
tests; xlc links with its own linkers. Docker adds the Linux runs to the tests.

```
bun install                               # once: the npm packages of the harness
bun tools/harness/main.ts help            # every command, with examples
bun tools/harness/main.ts build           # the compiler, build/xlc
bun tools/harness/main.ts test            # unit and e2e tests of build/xlc
bun tools/harness/main.ts selfhost build/xlc   # xlc builds itself to the same bytes
```

## Releases

Releases are made by [release-please](https://github.com/googleapis/release-please) and built by
GitHub Actions. The tag equals `XLC_VERSION` in `src/session/session.xl`. It is made last, after
every check passed and every asset is uploaded: a `v*` tag always has its files.

| Tag | Release |
| --- | --- |
| `vX.Y.Z` | stable, marked *latest* |
| `vX.Y.Z-rc.N` | preview, marked *pre-release* |

Assets are `xlc_<version>_<os>_<arch>.tar.gz` (`.zip` on Windows) and `checksums.txt` (SHA-256).

Commits on `main` follow [Conventional Commits](https://www.conventionalcommits.org/)
(`fix(codegen): ...`, `feat(cli): ...`). release-please keeps a release pull request open that
sets the next version in `XLC_VERSION`, `.release-please-manifest.json` and `CHANGELOG.md`; a
`fix`, `feat` or `perf` commit moves it, `docs`, `ci`, `test`, `refactor` and `chore` do not.
While `release-please-config.json` sets `"prerelease": true`, the next version is the next
`-rc.N`; a commit with the footer `Release-As: X.Y.Z` picks a version by hand (the first stable
release also sets `"prerelease": false`). Merging the release pull request creates a
draft release without a tag and starts the CI run that builds, tests, uploads and publishes it. When
that run fails, re-run its failed jobs, or push the fix and start
`gh workflow run ci.yml --ref main -f tag=vX.Y.Z-rc.N`. release-please runs only while the repository variable `RELEASE_PLEASE` is `on`
(`.github/workflows/release-please.yml`).

## Building xlang in GitHub Actions

`hasirciogluhq/xlc/actions/build` builds xlang programs on Linux, macOS and Windows runners with
a released xlc and stdlib, keeps compiled modules in the Actions cache across failed runs, and
uploads the outputs. Its versions are the tags `action-vX.Y.Z` (`action-v0` for the newest 0.x).
See [docs/build-action.md](docs/build-action.md).

```yaml
- uses: hasirciogluhq/xlc/actions/build@action-v0
  with:
    entries: src/main.xl
```

## Contributing

Where to report a problem is in [SUPPORT.md](SUPPORT.md): compiler bugs here, the language, the
`xl` tool and everything unsure in [xlang](https://github.com/hasirciogluhq/xlang). See also
[CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md) and the
[Code of Conduct](CODE_OF_CONDUCT.md).

## License

Licensed under the [Apache License, Version 2.0](LICENSE).

## Layout

```
src/lang/        lexer, preprocessor, macros, parser, AST, types, config, editions (all xlang)
src/sema/        modules, name tables, constant evaluation, layout, generic instances, packs
src/lower/       the lowering pass to the flat HIR: program.xl is its entry, state.xl the scopes and
                 the Lowerer, builder.xl the HIR arenas, items.xl the module items (globals, enums,
                 functions, methods), roles.xl the role registrations (before the bodies),
                 typing.xl the per-expression types, function.xl the expression walk and the
                 statement walk (loops, jumps, assignments, switch, defer, try), stmt.xl the switch
                 if-chain builder, queries.xl the compile-time queries (layout, enum values,
                 operator spellings, array length, constant initializers), diagnose.xl the
                 conversion, cast, index, slice, field, literal and C ABI checks, call.xl the calls
                 (functions, overloads, methods, function values), overload.xl the overload keys
                 and the choice among candidates, methods.xl the class declarations and the method
                 lookup through base classes and impls, generics.xl generic calls and generic
                 methods, instances.xl the generic instances and lazy instance methods, pack.xl
                 parameter packs (`..args`), inherent.xl struct `impl` calls
src/hir/         the flat HIR (abi.xl), its dump (dump.xl) and the reachability prune and the
                 collector over the optimized MIR (prune.xl)
src/mir/         HIR -> MIR (control-flow graph per function): builder/, model.xl, dump.xl, and
                 opt/ the optimization pipeline (pass manager, validator, the passes)
src/analysis/    static analyses over MIR (moves.xl, findings.xl): read only, findings sorted by
                 position
src/codegen/     the code generator (details in docs/codegen.md): target/ (triples), native/ (picks the
                 selector and writer per target), arm64/ and arm32/ (encode/ the instruction
                 encoders, isel/ the instruction selectors), x86/ (encode/ the x86 encoder and
                 asm/ the `__builtin_asm` assembler, both modes), x86_64/ and i686/ (isel/ the
                 selectors), wasm/ (WebAssembly modules), common/ (layout and types shared by
                 the selectors), obj/ (the format-neutral object), macho/, elf/, coff/ (the
                 object writers), header.xl (the C header, `--emit=header`)
src/driver/      the linker driver (`link.xl`, one file per format): finds the libraries and feeds
                 the linkers
src/link/        xlc's own linkers: ELF, Mach-O, PE/COFF, and the archive writer
src/util/        source files, diagnostics, timing, progress, and the compiler's own fast tables
                 (`strindex.xl`, `rapidhash.xl`), paths (`path.xl`)
src/cache/       the build cache on disk: the hashes of the modules, the objects and expansions of a
                 program and the units of the packages a later build reuses (docs/units.md)
src/session/     the compilation session: module loading, the multi-module lowering driver
src/main.xl      the CLI entry
src/cli.xl       the run a command line drives
src/cli/         the options (`args.xl`) and the output step: `emit.xl` (the orchestration), `entry.xl` (entry-point rules),
                 `program.xl` (prune, collector and link imports), `incremental.xl` (one object
                 per module, through src/cache), `console.xl` (terminal color)
test/native/     the arm64 and x86 encoders and the x86 `__builtin_asm` assembler checked against the
                 system assembler
test/e2e/        the binary on the host OS: starts, links only the OS, builds and runs programs
examples/        whole programs that check themselves on every target, some for open issues (docs/examples.md)
actions/build/   the GitHub Action that builds xlang projects with xlc (docs/build-action.md)
```
