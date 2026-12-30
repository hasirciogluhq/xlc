# WebAssembly

How to build a WebAssembly module, what it asks of its host, and how the backend is built.

## Targets

| `--target` | Host | `os` |
| --- | --- | --- |
| `wasm32-wasip1` | WASI preview 1: Node, wasmtime | `wasi` |
| `wasm32-unknown-unknown` | a page, or any JavaScript | `none` |

- `arch` is `wasm32`, a pointer has 32 bits. The output is one `.wasm` module; no linker runs.
- The host MUST know bulk memory and conversions that do not trap. A program with `try` also needs exceptions with
  `try_table`, and from `-O2` on a program may need tail calls.

```
xlc main.xl --target wasm32-wasip1 -O3 -o main.wasm
xlc page.xl --target wasm32-unknown-unknown -O3 -o page.wasm
```

## Imports and exports

- `@library("MODULE") declare fn NAME(...)` imports NAME from MODULE. A function that is not called is not imported.
- For a page, each `export(c) fn` of the program is an export. `@entry` is not needed. When there are `@init`
  functions, the page calls `_initialize()` once before any other function. `@fini` functions do not run.
- For WASI the export is `_start`: it runs the `@init` functions, `@entry` and the `@fini` functions.
- The memory is exported as `memory`. Numbers and pointers cross the border; a text is an address and a length. An
  `i64` is a BigInt in JavaScript, and a `u32` arrives signed (`x >>> 0`).
- An `export(c) global` is E0714.

## Not supported

Threads, sockets, processes, `syscall`, `-g`, a backtrace, `.xlu` units and `--incremental`. What is asked for
and missing is refused, never skipped.

## The backend

`src/codegen/wasm`, one compiler unit; its `index.xl` lists the files.

- **Control flow** (isel/flow.xl): the blocks of the graph are nested by dominance into `block`, `loop` and `if`.
- **Memory**: a local whose address is taken, and a value that is no number, lies on a stack in memory. Address 0 is
  ordinary memory.
- **nil** (isel/nil.xl): a pointer that may be nil is tested before it is used, and nil runs `unreachable`, which `try`
  does not catch. An address below 1024 counts as nil. A field 1024 bytes or more from the start of its object is
  not found.
- **Panics** (isel/unwind.xl): `throw` and `try_table`. An uncaught panic is a trap or the exit of the host.
- **Tail calls** (isel/call.xl): from `-O2` on, the calls `findTails` (common/tail.xl) finds are `return_call` and
  `return_call_indirect`, when the result has the same form and no argument lies in the frame.
- **shrink/**, from `-O1` on: set and get become a tee, dead writes, branches to the next place and code after a jump
  go, locals get the shortest numbers.
- **module/**, from `-O1` on: functions with the same type and code are one. Their pointers still differ, as each
  keeps its element of the table.
- `__builtin_asm` has five templates (isel/asm.xl): `memory.grow {0}` with `inout(reg)`, `memory.copy {0} {1} {2}` and
  `memory.fill {0} {1} {2}` with `in(reg)`, `throw` and `unreachable`. The interpreter
  runs `memory.copy` and `memory.fill` (src/interp/machine.xl), so code made of them works at compile time.

Speed is measured with `--no-liftoff` too: the first compiler of V8 keeps each local in the frame, so a short loop can
look slower there while the final code is equal.

## Tests

- test/e2e/wasm, run in Node: `bun tools/harness/main.ts e2e XLC wasm/`.
- `bun tools/harness/main.ts unit --target wasm32-wasip1 XLC`: the programs of test/unit in Node, with the stdlib from
  its source. A line `// wasm32: no REASON` in a program skips it. The stdlib needs its `sys/wasi` layer; without it
  the command says so and runs nothing. `HARNESS_STD=DIR` names another stdlib.
