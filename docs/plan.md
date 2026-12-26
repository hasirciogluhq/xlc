# Plan

The one plan of this repository: what is left to build, in the order it is built. A finished item is
deleted from this file. No other document holds steps, tasks or progress.

- Each step lands with the tests that fail without it and keeps the self-host fixpoint
  (docs/harness.md).
- Generated code MUST be at most 1 percent slower than the fastest other language in every case of
  `bench_langs` (docs/quick.md).
- What steps 8 and 9 name in xl-std waits. What step 2 names there goes into its v2.0.0.
- Until the stable v1 release xlc keeps no backward compatibility.
- macOS and Windows x86-64 are built and tested locally in every step: macOS arm64, macOS x86-64 under
  Rosetta, Windows x86-64 with `kr`. Linux MAY be checked in the local container (CLAUDE.md, "Tests").
  Windows arm64 is written with them and runs only in CI. i686, arm32 and the full check of Linux
  follow in step 10. CI is the last check.

## Measurements

macOS arm64, 2026-12-23, the least of 10 runs beside other work.

| Build | Now | Target |
|---|---|---|
| hello world `-O0` | 0.08 s | 0.08 s |
| self-build `-O0` | 0.76 s | 1.0 s |
| self-build `-O3` | 1.27 s | 1.5 s |

- The self-build at `-O0` by phase: hir 171 ms, load 169, analysis 130, codegen 121, mir 55, opt 28,
  link 27, sema 25. At `-O3` opt takes 481 ms and codegen 157.
- The largest passes at `-O3`, summed over all threads: copy-prop 431 ms, licm 357, bce 327,
  simplify-cfg 289, gvn 258, sroa 251.
- Generated code at `-O3` against Rust, the cases over 2x: hashmap/lookup-miss 8.9x, vec/clone 8.8x,
  std-sort 6.9x, hashmap/lookup-hit 5.5x, hashmap/remove 5.5x, vec/pop-all 4.8x, vec/push-grow 4.0x,
  hashmap/iterate 3.5x, vec/string-build 3.4x, hashmap/string-keys 3.3x, hashmap/insert 3.0x,
  vec/struct-vec 2.0x. Target: none over 2x.

## Steps

### 1. Two bugs, before all other steps

- xlc crashes (SIGSEGV, no message; `xl` shows exit 255) when a type that is not imported stands in the methods of an
  interface and its `impl`. Expected: E0706, as in a plain function. rc.22 and rc.23 have it.

  ```
  interface Stream {
      fn write(self, data: str) -> Result<usize, i32>
  }
  class Secured { }
  impl Stream for Secured {
      fn write(self, data: str) -> Result<usize, i32> { return Result.Ok(data.len) }
  }
  @entry fn main() -> i32 { return 0 }
  ```

- The call of a value that is no function is accepted: `lowerValueCall` (src/lower) does not refuse it. `n("text")` with
  `n` an `i32`, and `m.keys()` on a `HashMap`, whose `keys` is a field of type `*K`: the program jumps into the data and
  ends in SIGBUS. Expected: a compile error.

### 2. Speed of generated code

One item after the other: they all change src/mir/opt. The times are ms on macOS arm64, before and after. Those marked
"C" were measured on C code with the same instructions, not on output of xlc.

- 2.1 `unborrow` (src/mir/opt/unborrow.xl) is in; hashmap/lookup-hit 394 to 205, Rust 60. Left: its cost in compile time
  is not measured, and test/unit/opt_unborrow.test.xl exits 255 on Windows i686 under `kr`, with rc.22 and `-O0` too.
- 2.2 A zero fill at `-O3` goes through a stack slot in every turn of the loop; the value is made once before the loop.
  35 to 7 (C). arm64 selector; x86-64 is not checked yet. Small.
- 2.3 Bit idioms become one instruction: popcount 52 to 24, count of trailing zeros 60 to 23, byte swap 43 to 23 (C), count
  of leading zeros, or-not, `eor` with a shifted operand. A rotate by a variable only when the count is proven to be at
  most the width: a shift by the width or more gives 0 in xlang. On x86-64 `popcnt`, `lzcnt` and `tzcnt` need `--cpu`.
- 2.4 Known bits and value ranges: guards of shifts, bounds checks of table reads (`u8` into 256 entries, `x % 10` into 10)
  and extensions that cannot matter go away. 31 to 27 (C).
- 2.5 Byte loads and stores that are joined into one: 86 to 23 (C). It needs the full unroll of small constant loops with
  the indexes folded. `loadLe64` of the std hash gains too. No store that may alias, no volatile or atomic access between.
- 2.6 The inliner takes `siphash13` into `hashU64`.
- 2.7 Search loops with an early exit compare 16 bytes per turn: 21 to 5. The reads are aligned, so that none crosses into
  a page that is not mapped. Large.
- 2.8 A struct field or the cell before stays in a register over a loop: vec/pop-all 45 to 14, dp/levenshtein 25 to 13,
  vec/reverse 36 to 22, sort10/selection 53 to 27. Correct aliasing is the hard part. Large.
- 2.9 A comparison given as a function is called directly in a copy of the callee: sort10/std-sort 88 to 59, Rust 13.
- 2.10 Smaller: a loop with no effect is removed; float constants leave the loop (numeric/mandelbrot 44 to 37); a
  conditional count is vectorized; iterator options live in registers (hashmap/iterate 154 to 113); unswitching.
- Tried without gain: a comparison chain as a bit mask (25 to 46), a swap without a branch in comb sort.

In xl-std, for v2.0.0:

- `Vec.truncate` walks all elements also when `T` needs no drop: vec/clone 217 to 68.
- The heap keeps a bounded number of free blocks above 8 MiB instead of `munmap` and `mmap` each time: vec/clone 68 to 27.
- `HashMap` gets one table with a control byte per slot. The default hash stays safe against chosen keys (HashDoS) and
  gets fast; a weak hash is no default. Prototype with SipHash: lookup-hit 86, Rust 60.
- `Allocator.realloc` for a `Vec` that grows (vec/push-grow 58, C 15; not tried).
- A faster stable sort (not proven to be the cause of what 2.9 leaves).

### 8. Metaprogramming (docs/metaprogramming.md)

- xl-std: `std/meta` (the description parsed into records, a source builder) and `std/derive` (`eq`,
  `clone`, `debug`, `hash`, `default`).
- xl-std writes `macro assert(...)`; then `define name(...) { ... }` is an error and `define` means a
  constant only.
- The language docs of attribute functions, compile-time calls and macros (xlang repository), with the
  first release that has them.

### 9. Verification (docs/verification.md)

- Property-based testing: generators and shrinking in std/testing (xl-std), the clauses as the oracle.
- The language docs of `@proof`, `@unwind`, `__builtin_any`, `assume` and the wrapping builtins (xlang
  repository), with the first release that has them.
- `--verify`: a `declare fn` with clauses that takes a pointer (what it may write through it).
- Refinement types (`type Index = usize where it < N`), if at all.

### 10. The other systems and CPUs

- arm32 and i686: the linear scan of arm64 and x86-64 (src/codegen/common/regalloc.xl), and their tail
  calls as jumps (src/codegen/common/tail.xl).
- arm32 copies several words at once.
- Windows on arm64 and i686: what steps 1 to 9 changed still has to be run; what fails is fixed.
- Linux on x86-64, arm64, i686 and arm32: what steps 1 to 9 changed is checked and fixed.

### 11. CI

- One full CI run on every host; what fails is fixed until it is green.

### 12. The Windows MSVC targets

- Every "Missing" of docs/pc-windows-msvc/docs.md. The order: image and object parity, own import tables, security features, the PDB comparison, i686. Built beside steps 8 to 11.

### 13. Build cache and `--serve`

Built with step 14 after steps 1 and 2, before steps 8 to 12. The slices of both steps are built in the order of their
numbers. Each works from end to end and lands with its tests and documents. What a slice names in `xl`
or xl-lsp is done in their repositories and needs a release of xlc.

- 13.4 `xl env --json` names the roots that are the program's own and whether the cache is off, so that xl-lsp
  and `xl build` give xlc the same options (xlang repository).
- 13.6 Left of the speed of `--serve`: the first check of a program with a lent `switch` sums up all its functions
  (src/lower/lent.xl `checkLentWhole`) and is slower than a plain `--check`. src/lower/lent.xl is over 1000 lines and
  is split.
- xl-lsp for `--serve` is released right after xlc 1.0.0-rc.23.
- `export const LIMIT: i32 = 10 / (SIZE as i32 - 4)` with `SIZE` 4 passes `--check` and fails in code generation.
- 13.7 Incremental at `-O2` and `-O3`. The key of a module holds the bodies inlined into it, and code
  nothing reaches is left out at link time. The program is not slower or larger than without the cache.
- 13.8 xl-vscode and xlang-docs follow the package store of `xl` (`$XLANG_HOME/pkg`), with the `xl` release
  that has it.

### 14. Plugins

xlc gives the support only: no pass is built in and xlc knows no pass by name. The plugin's author
chooses the names, the options and what the pass does, such as `flatten`, `virtualize`, `obfuscate` or
`encryptStrings`.

```
@pass(stage = beforeOptimization)
export fn virtualize(ctx: *PassContext, f: *MirFunction, level: i64 = 1) { ... }

@virtualize(level = 2)
fn check() -> bool { ... }
```

- A plugin comes in one of two ways, and the code that uses it is the same for both:
  - a package in source (or a unit), found through the import and run in the compile-time interpreter. It
    works on every host. This is the default;
  - a shared library, `--plugin NAME=PATH`. It is built for the system and CPU xlc runs on, not for the
    target, so its author ships one file per host. It names its passes and their parameters to xlc. One of
    another interface version is refused. Only the command line or the project's own manifest names it.
- `ctx` holds the target triple, system, CPU, pointer width, optimization level, debug flag and a seed,
  and reports errors and warnings. A pass reads the target from it, not from `#if`, which in a shared
  library is that of the host. There is no global configuration. A pass that does not support a target
  checks `ctx` and reports an error.

- A stage is `beforeOptimization`, `afterOptimization` (the default) or `link`.
- The types a pass gets come from xlc, not from a library. They are a documented, versioned interface.
- The name is found through the import. It gives no W0777, also in a build that does not run passes; a
  name nobody defines still gives it. Arguments are bound as those of an
  attribute function (docs/metaprogramming.md).
- The attribute turns the pass on for one function. Passes run in the order the attributes are written.
  Several `@pass fn` of one name with different stages and the same options run from one attribute.
- A marked function is not inlined before its passes ran.
- A pass says what it reads: a function (the default), a module or the program. Its code, options and
  order go into the cache key. A pass that says it is not deterministic turns the cache off for the
  modules it touches.

Slices:

- 14.1 `@pass` on the MIR of one function, both optimization stages: definition, use, `ctx`, cache key, the
  MIR verifier after each pass, an option that turns passes off, a step limit that fits passes, and the
  names in `--serve`. The example is `flatten`, and its time is measured.
- 14.2 Passes that add functions and data to a module. The examples are `encryptStrings` and `virtualize`.
- 14.3 The `link` stage: symbols and sections of the program. The example hides names.
- 14.4 External tool: `xl build` runs a tool on the linked file (xlang repository; xlc runs no program).
  Only the project's own manifest can name a tool, never a dependency. On macOS the file is signed again.
- 14.5 `--plugin` with a shared library: macOS, then Windows. Linux last: the released xlc must be able to
  load one there. The hash of the file goes into the cache key.
- 14.6 The whole of steps 13 and 14 on Windows x64 with `kr`, on Linux in the container, then in CI.

E2e tests of 14.1 to 14.5: the changed program gives the same result as the plain one, also with
unwinding, `-O0` and `-O3`, a cold and a warm cache; an unmarked function is unchanged; a failing tool and
a pass that returns bad MIR stop the build with a clear error. The examples live in test/.

### 15. Shorter compiler source

No change of behavior. One commit per directory, each proven by a self-build and the same output.

- src/codegen, src/link, src/driver, src/query, src/serve, src/cli and src/cli.xl: delete the initial
  values in `init` that repeat zero bytes ("Values not given", docs/ownership.md).
- The same directories: `for x in v` for a loop over `0..v.length()` that starts with `v.get(i)`. A loop
  that may change the length of its list stays.
- Move the option parsing of src/cli.xl to a class in src/cli/args.xl. An option with an empty value,
  such as `--dump-layout ""`, still says that it needs a value.

## On hold

Each starts only when the user says so.

- A debugger test on Windows arm64: it needs a released xlc for that host.
