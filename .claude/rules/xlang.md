---
name: xlang
description: What xlang and xlc are, the syntax, the semantics, the compiler's structure and where to look. Loads in every session.
---

# xlang and xlc in one file

- This file MUST be enough to start work; other documents are read only for the part that is touched (index at the end).
- A change of the language, a compiler unit or a command MUST update this file in the same change.
- When this file and the compiler disagree, the compiler is right and this file MUST be fixed.

## What it is

- **Goal**: as easy to read and write as Go, as strong as Rust, as close to the machine as C. Fast code comes first.
- One language for programs, libraries, firmware, kernels and drivers. No garbage collector and no runtime that must be there.
- Ownership without a borrow checker: values that need drop move and are dropped once. Lifetimes are not checked; frames are.
- xlc is written in xlang and builds itself. Its code generators, assemblers and linker are its own: no LLVM, no C compiler.
- xlc knows no library type. The stdlib plugs in through language forms and `register(role)` functions.
- Targets: macOS arm64, x86-64; Linux arm64, x86-64, armv7, i686; Windows arm64, x86-64, i686; no OS: x86-64, arm64, Cortex-M;
  WebAssembly: `wasm32-wasip1`, `wasm32-unknown-unknown` (a page).
- There is no compatibility promise before v1 and one edition, `2027-q1-merve`.

## The language by example

This program compiles without a warning and exits 0 at `-O0` and `-O3`.

```xlang
from "std" import String, Vec, HashMap, Option, Result, println, format
import * as thread from "std/thread"

const LIMIT = 3                          // no type: takes the type of its use
const TABLE: [i32; LIMIT] = [1, 2, 3]
global counter: i32 = 0                  // constant initializer, never dropped
type Names = Vec<String>

enum Mode: u8 { Read, Write = 4 }        // value enum
enum Shape {                             // payload enum
    Dot
    Line(i32)
    Rect(i32, i32)
}

struct Point { x: i32, y: i32 }          // plain data, copied
impl Point {
    static fn origin() -> Point { return Point { x: 0, y: 0 } }
    fn sum(self: *Point) -> i32 { return self.x + self.y }
}
fn ==(a: *Point, b: *Point) -> bool { return a.x == b.x && a.y == b.y }

interface Area { fn area(self) -> i32 }
impl Area for Point { fn area(self) -> i32 { return self.x * self.y } }
fn areaOf(a: Area) -> i32 { return a.area() }              // dynamic: an interface value
fn areaIn<T: Area>(a: *T) -> i32 { return a.area() }       // static: one copy per type

class Animal {                           // a resource, an invariant or a base class
    name: String
    fn init(self, name: str) { self.name = String(name) }
    fn drop(self) { counter += 1 }       // must accept zero bytes
    fn &(self) -> str { return self.name.asStr() }         // `&animal` where a `str` is expected
    virtual fn legs(self) -> i32 { return 0 }
}
class Dog : Animal {
    fn init(self) { super.init("dog") }
    override fn legs(self) -> i32 { return 4 }
}

enum ParseError { Empty, Bad(u8) }
fn digit(text: str) -> Result<i32, ParseError> {
    if text.len == 0 { return Result.Err(ParseError.Empty) }
    local c = text[0]
    if c < b'0' || c > b'9' { return Result.Err(ParseError.Bad(c)) }
    return Result.Ok((c - b'0') as i32)
}
fn twice(text: str) -> Result<i32, ParseError> { return Result.Ok(digit(text)? * 2) }

fn apply<F: fn(i32) -> i32>(f: F, x: i32) -> i32 { return f(x) }
fn power(base: i32, exponent: u32 = 2) -> i32 {
    local out = 1
    for _ in 0..exponent { out *= base }
    return out
}
macro square(x: expr) { x * x }

fn size(s: Shape) -> i32 {
    switch s {                           // must cover every variant, no fallthrough
        case Shape.Dot { return 0 }
        case Shape.Line(n) { return n }
        case Shape.Rect(w, h) { return w * h }
    }
}

fn work(arg: *void) { *(arg as *i32) = 7 }

@test fn powerHasADefault() { assert!(power(3) == 9 && power(2, 5) == 32) }

@entry fn main(argc: i32, argv: **u8) -> i32 {
    local p = Point { x: 2, y: 3 }
    p.x += 1
    local buf: [u8; 4] = [0; 4]
    local part: []i32 = TABLE[1..]       // slice; `[]mut T` can be written
    local (q, r) = (7 / 2, 7 % 2)

    local names: Names = Vec<String>()
    names.push(String("a"))              // the Vec owns it now
    names.push(format("b{}", 1))
    for name, i in names { println("{} {}", i, name) }     // `name` is a *String into the Vec

    local ages = HashMap<String, i32>()
    ages.put(String("ada"), 36)

    local dog: *Animal = new Dog() as *Animal
    defer delete dog                     // no garbage collector
    local text: str = &*dog

    local k = 10
    local sum = apply(|x| x + k, 1)      // closure, inlined
    local seven = 0
    thread.threadJoin(thread.threadStart(work, &seven as *void))

    switch twice("4") {
        case Result.Ok(v) { sum += v }
        case Result.Err(e) { return 1 }
    }
    outer: for i in 0..=3 {
        while true {
            if i == 2 { break outer }
            continue outer
        }
    }
    try { panic("caught") } catch message { counter += 1 }
#if os == "windows"
    println("windows")
#endif
    local ok = areaOf(p) == 9 && areaIn(&p) == 9 && p.sum() == 6 && p != Point.origin() && sum == 19 && seven == 7
        && size(Shape.Rect(2, 3)) == 6 && square!(1 + 2) == 9 && dog.legs() == 4 && text == "dog" && counter == 1
        && q == 3 && r == 1 && part.len == 2 && buf.len == 4 && ages.length() == 1 && Mode.Write as u8 == 4
    return ok ? 0 : 2
}
```

## Rules of the language

- **Text**: one statement per line, no `;`. Comments `//` and `///`. A character is `b'x'`, a raw string `r"..."`, a text of
  several lines `"""`. `from` is a keyword.
- **Precedence** is Go's: `* / % & << >>`, `+ - | ^`, comparisons, `&&`, `||`, `? :`. `as` binds tighter than all of them.
- **Numbers**: `i8` to `i64`, `u8` to `u64`, `isize`, `usize`, `f32`, `f64`. A conversion that loses or changes the sign needs
  `as`. An index out of bounds and a division by zero panic; overflow wraps and a shift by the width or more gives 0.
- **Modules**: a file is a module, `"x"` is `x.xl` or `x/index.xl` beside it, `-M NAME=DIR` binds a root. `export` makes a name
  visible; `export { a } from "m"` passes it on.
- **`self`** is a pointer in a class body and in `impl I for T`. In an inherent `impl T` bare `self` is a copy: write `self: *T`.
- **Ownership**: a type with `drop`, or one that holds such a type, moves when it is used as a value. A use after it is E0780. A part
  is not moved out of its owner (E0720): `clone()` it or take its address. A global never needs drop (E0721, E0758).
- **Lending**: `*T`, `str`, `[]T` own nothing. A view of a local that leaves its frame is E0767. So is a pointer to a droppable
  local used after its block, and `list.push(&x)` when `list` outlives the function of `x`. A view that a method returned
  (`asStr()`) and some stores of a callee are not followed (docs/ownership.md), so their life is the author's duty.
- **`switch`** on `*p` or `x.f` lends the payload; on a local it moves it. A payload enum without `default` covers all (E0750).
- **`e?`** gives the success value or returns the failure. A **panic** ends the program or the nearest `try`; errors that a caller
  can handle are `Result`, absence is `Option`.
- **Generics** are monomorphized; the body is checked per instance, a constraint `<T: A + B>` at the call.
- **Overloads** go by argument types: as written first, then by lending, then with default values. Defaults are constants, last
  parameters only. Arguments have no names.
- **Compile time**: `const` calls run functions in an interpreter. `macro` works on tokens and is hygienic, `@macro fn` gets text,
  `@attribute fn` returns source for a declaration (`@derive`).
- **Contracts**: `requires`, `ensures`, `invariant`, `decreases` are tested at run time; `@proof fn` and `ensures` are proved for
  every input by `xlc --verify`.
- **Roles**: `register(panic)`, `alloc`, `free`, `unwind`, `args`, `test`, `testMain`, `personality`; a program replaces a library's.
- **It does not exist**: `let`, `var`, `null`, `where`, lifetimes, traits with default bodies, named arguments, multiple inheritance,
  `async`, typed exceptions, run-time reflection, `impl` on a pointer or slice.
- `xlc --explain E0720` tells about a code.

## Close to the machine

- `*T` arithmetic and `as`, `@repr(c)`, `@packed`, `@align(N)`, `@section("x")`, `@naked`, `@threadLocal`, `@weak`,
  `sizeOf`, `offsetOf`, `staticAssert`, `__builtin_asm`, `__builtin_atomic*`, `__builtin_read` and `__builtin_write` (copy
  a value and drop or move nothing), `syscall`. A plain struct is reordered to save space; `@repr(c)` keeps the order.
- One instruction each, on integers of any width: `__builtin_mulHigh(a, b)` (the upper half of the double-width product),
  `popCount`, `leadingZeros`, `trailingZeros` (a `u32`), `byteSwap`, `rotateLeft(x, n)`, `rotateRight`; `__builtin_sqrt` of a
  float. They run at compile time too, and all but `sqrt` in proofs.
- `__builtin_asm` knows the carry, vector, AES, SHA and carry-less multiply instructions; the flags do not live from one
  template to the next. Whether the CPU has them is for the program to ask.
- C: `@library("name") declare fn f(...)`, `export(c) fn`, the function type `fn(c)(...)`. `--emit header` writes the header
  for C and C++: what the program itself exports; a type without `@repr(c)` behind a pointer is only named. `stdcall`,
  `fastcall` and `thiscall` stand where that `c` does (`declare(stdcall) fn`): Windows on i686, the same as `c` elsewhere.
- **No OS** (`x86_64-unknown-none`, `thumbv7em-none-eabi`): `@entry` is `_start`, usually `@naked`; no stack and no hooks are set up.
- **WebAssembly**: `@library("MODULE") declare fn` imports from the host, `export(c) fn` is what a page calls. No threads,
  sockets or `syscall`; `os` is `wasi` or `none`, `arch` is `wasm32`.
- **Windows protection**: `--guard=cf` is control flow guard, `--cet=on` the shadow stack (x64 only).
- **Windows driver**: `--emit driver` writes a `.sys`. A panic is a bug check. What the kernel calls is `export(stdcall) fn`. `test/e2e/driver/kernel` is the package with
  devices, locks, timers, threads and pool memory. It has no network part. What it lacks, network interfaces of the kernel
  included, is declared with `@library("FILE") declare(stdcall) fn`; no example in this repository does that yet.

## The stdlib (repository xl-std, `import "std"`)

- `Vec`, `HashMap`, `HashSet`, `BTreeMap`, `Deque`, `BinaryHeap`, `Option`, `Result`, `Box`, `Rc`, `Arc`; `String`, `format`,
  `println`; `io` (files, streams), `net` (TCP, UDP, DNS), `thread` (threads, `Mutex`, `Cond`), `time`, `math`, `random`, `regex`,
  `encoding` (JSON, base64, ...), `checksum`, `testing`, `derive`. Crypto, JWT and JWS are the package `xl-crypto`.
- The source is below the path that `bun tools/harness/main.ts std` prints. Look there for a signature before writing a helper.

## The compiler

A build goes from top to bottom:

| Step | Place | What |
| --- | --- | --- |
| start | `src/main.xl`, `src/cli.xl`, `src/cli` | options, then one stage after the other through `src/session` |
| tokens to AST | `src/lang` | lexer, `#if`, macros, parser |
| names, types | `src/sema` | types, layout, constants, conversions |
| compile-time code | `src/interp` | the MIR interpreter, attributes, function macros |
| AST to HIR | `src/lower` | overloads, generics, moves, drops, patterns, closures, vtables |
| HIR | `src/hir` | typed and flat |
| MIR | `src/mir/model.xl`, `builder` | the control-flow graph of each function |
| checks on MIR | `src/analysis` | moves, frames, nil, unset locals |
| optimizer | `src/mir/opt` | one table, `levelPasses` in `index.xl`, says what runs at each `-O` |
| machine code | `src/codegen` | `arm64`, `x86_64`, `i686`, `arm32`: `isel` selects, `encode` writes bytes; `common` is shared; `wasm` writes a whole module |
| object, link | `src/codegen/{elf,macho,coff}`, `src/link`, `src/driver` | files and xlc's own linker |

Beside it: `src/unit` (packages compiled ahead, `.xlu`), `src/cache` (`--incremental`), `src/verify` (`--verify`, own SAT solver),
`src/serve` (the editor server, JSON lines on stdin and stdout), `src/query` (its answers), `src/util` (tables, sorts, diagnostics).

- A new form is lowered to what exists before a HIR or MIR node is added: each node costs every pass and CPU.
- The source builds with the pinned release (`tools/harness/toolchain.json`), so a new form cannot be used in `src` at once.
- Same input, same bytes: output never depends on threads, hash order, time or addresses.
- A pass uses only facts that are proved; to do nothing is always right.
- A diagnostic has a code of the table in `src/util/diagnostics.xl`, names what the user wrote and says how to fix it.

## Commands

```
bun tools/harness/main.ts build -o DIR/xlc           # the compiler of the tree, a few seconds
bun tools/quick/main.ts run FILE.xl                  # -O0 and -O3 must print the same
bun tools/quick/main.ts unit PATTERN                 # suites by pattern; help lists all checks
xlc FILE.xl $(bun tools/harness/main.ts flags) -o X  # flags give a program the stdlib
xlc FILE.xl --dump-mir=PASS | --dump-hir | --dump-layout=TYPE | --time-passes
```

## Where to read more, only when needed

| Work on | Read |
| --- | --- |
| writing .xl | the skill `xl-code-quality` (required) |
| drop, move, lending; classes; constraints; patterns; constants | docs/ownership.md, classes.md, constraints.md, patterns.md, constants.md |
| macros, attributes; proofs; `@test` | docs/metaprogramming.md, verification.md, tests.md |
| a pass or a selector | the skill `xlc-optimizer-pass`, docs/codegen.md |
| linker; units and cache; editor server | docs/linker.md, units.md, serve.md |
| kernel, firmware, driver; WebAssembly | docs/bare-metal.md, windows-driver.md; wasm.md |
| tables and sorts of the compiler | docs/util.md |
| tests and measurements | docs/harness.md, quick.md, bench.md |
| the programs of examples/ | docs/examples.md |
| what is open | docs/plan.md |
