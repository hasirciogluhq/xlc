# Plan

The one plan of this repository: what is left to build, in the order it is built. A finished item is
deleted from this file. No other document holds steps, tasks or progress.

## Order

One list, one number. Work goes from top to bottom. "Waits for" names the steps that MUST be finished
first; a step that waits for nothing MAY run beside every other one.

| Step | What | Waits for |
|---|---|---|
| 1 | Speed of generated code | nothing |
| 2 | The Windows MSVC targets | nothing |
| 3 | Metaprogramming | nothing |
| 4 | Verification | nothing |
| 5 | `--serve` and the editor tools | nothing |
| 6 | Incremental builds at `-O2` and `-O3` | 1 |
| 7 | Plugins | 6 |
| 8 | The other systems and CPUs | 1 to 7 |
| 9 | CI | 8 |

- When a step is finished or moved, the steps are numbered again, here and below.
- In one checkout only one agent changes src/ at a time. Steps that run side by side need a worktree
  each, or work in another repository (xl-std, xlang, xl-lsp).

## Rules

- Each step lands with the tests that fail without it and keeps the self-host fixpoint
  (docs/harness.md).
- Generated code MUST be at most 1 percent slower than the fastest other language in every case of
  `bench_langs` (docs/quick.md).
- What a step names in xl-std goes into a 2.x release of it.
- Until the stable v1 release xlc keeps no backward compatibility.
- macOS and Windows x86-64 are built and tested locally in every step: macOS arm64, macOS x86-64 under
  Rosetta, Windows x86-64 with `kr`. Linux MAY be checked in the local container (CLAUDE.md, "Tests").
  Windows arm64 is written with them and runs only in CI. i686, arm32 and the full check of Linux
  follow in step 8. CI is the last check.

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

### 1. Speed of generated code

The items follow each other. Times are ms on macOS arm64.

- 1.1 The std pin of tools/harness/toolchain.json moves from v1.11.0 to v2.3.0.
- 1.2 `bench_langs` with all of bench/cmp. Each case that misses the rule of 1 percent becomes an item here.
- 1.3 A `HashMap` lookup takes about 262 instructions a hit, Rust 77 (hashmap/lookup-hit 102, Rust 60): about
  200 of them in the caller, where the hash is inlined and its constants are made in the loop; `find` saves
  10 registers and loads the fields of the map again.
- Tried without gain: unswitching (no hot loop of bench/cmp or of the compiler has the form), a comparison chain as a bit mask (25 to 46), a swap without a branch in comb sort,
  float constants before the loop (numeric/mandelbrot stays at 43 on arm64), the removal of loops with no
  effect (xlc and bench/cmp have none).

### 2. The Windows MSVC targets

- Every "Missing" of docs/pc-windows-msvc/docs.md. The order: own import tables with `--crt=ucrt`, security
  features (`/GS`, guard checks before the calls of xlang), stack probes on arm64 and i686, the comparison
  with link.exe and the PDB comparison on a Windows runner, i686.
- src/link/pe.xl is over 2300 lines and is split.

### 3. Metaprogramming (docs/metaprogramming.md)

- 3.1 Compiler bug: two generic methods of one name in a class (`fn put<T>` and `fn put<K, V>`) crash the
  compiler when one is called.
- 3.2 xl-std: `std/meta` reads the `base` line of a class. Until then `equality` and `hashKey` of
  `std/derive` skip the fields of a base without an error, so two different values are equal and one key
  of a `HashMap`; `display` leaves them out; `clone` and `defaultValue` refuse every class. It needs the
  first release of xlc that writes the line.
- 3.3 Compiler bug: a macro called without `!` compiles and does nothing, so `assert(false)` passes. The name
  of a macro in any other place than `name!(...)` becomes an error.
- 3.4 `define name(...) { ... }` is an error and `define` means a constant only. It needs the xl-std release
  with `macro assert`, and the std pin of tools/harness/toolchain.json on it.
- 3.5 The language docs of attribute functions, compile-time calls and macros (xlang repository), with the
  first release that has them.

### 4. Verification (docs/verification.md)

- 4.1 The language docs of `@proof`, `@unwind`, `__builtin_any`, `assume` and the wrapping builtins (xlang
  repository), with the first release that has them.
- 4.2 `--verify`: a `declare fn` with clauses that takes a pointer (what it may write through it).
- 4.3 Refinement types (`type Index = usize where it < N`), if at all.

### 5. `--serve` and the editor tools

What an item names in `xl` or xl-lsp is done in their repositories and needs a release of xlc.

- 5.1 The first check of a program with a lent `switch` sums up all its functions (src/lower/lent.xl
  `checkLentWhole`) and is slower than a plain `--check`. src/lower/lent.xl is over 1000 lines and is split.
- 5.2 `xl env --json` names the roots that are the program's own and whether the cache is off, so that xl-lsp
  and `xl build` give xlc the same options (xlang repository).
- 5.3 The release of xl-lsp for `--serve`. It needs xlc 1.0.0-rc.24 or newer.
- 5.4 xl-vscode and xlang-docs follow the package store of `xl` (`$XLANG_HOME/pkg`), with the `xl` release
  that has it.

### 6. Incremental builds at `-O2` and `-O3`

- The key of a module holds the bodies inlined into it, and code nothing reaches is left out at link time.
  The program is not slower or larger than without the cache.

### 7. Plugins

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

The items follow each other. Each works from end to end and lands with its tests and documents:

- 7.1 `@pass` on the MIR of one function, both optimization stages: definition, use, `ctx`, cache key, the
  MIR verifier after each pass, an option that turns passes off, a step limit that fits passes, and the
  names in `--serve`. The example is `flatten`, and its time is measured.
- 7.2 Passes that add functions and data to a module. The examples are `encryptStrings` and `virtualize`.
- 7.3 The `link` stage: symbols and sections of the program. The example hides names.
- 7.4 External tool: `xl build` runs a tool on the linked file (xlang repository; xlc runs no program).
  Only the project's own manifest can name a tool, never a dependency. On macOS the file is signed again.
- 7.5 `--plugin` with a shared library: macOS, then Windows. Linux last: the released xlc must be able to
  load one there. The hash of the file goes into the cache key.
- 7.6 The whole of steps 5 to 7 on Windows x64 with `kr`, on Linux in the container, then in CI.

E2e tests of 7.1 to 7.5: the changed program gives the same result as the plain one, also with
unwinding, `-O0` and `-O3`, a cold and a warm cache; an unmarked function is unchanged; a failing tool and
a pass that returns bad MIR stop the build with a clear error. The examples live in test/.

### 8. The other systems and CPUs

8.1 to 8.3 wait for nothing and MAY be done earlier.

- 8.1 Windows on i686: every program with std exits 255 under `kr`, also an empty `main`. The cause is not
  known.
- 8.2 arm32 and i686: the linear scan of arm64 and x86-64 (src/codegen/common/regalloc.xl), and their tail
  calls as jumps (src/codegen/common/tail.xl).
- 8.3 arm32 copies several words at once.
- 8.4 Windows on arm64 and i686: what the steps before changed still has to be run; what fails is fixed.
- 8.5 Linux on x86-64, arm64, i686 and arm32: what the steps before changed is checked and fixed.

### 9. CI

- One full CI run on every host; what fails is fixed until it is green.

## On hold

Each starts only when the user says so.

- A debugger test on Windows arm64: it needs a released xlc for that host.
