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
- Generated code at `-O3`, 2026-12-28, 60 cases, geometric mean: 1.08x the time of Rust, 0.81x of Go, 1.10x of C,
  0.98x of C++. The cases that miss the rule are in step 1.

## Steps

### 1. Speed of generated code

The items follow each other. Times are ms on macOS arm64: xl, then the fastest other language, from one run of
`bench_langs` with 3 runs a case. A difference below 10 percent is measured again before work on it.

- 1.0 A bug first: the operands of one expression run out of order when one of them puts statements in front of
  the whole (`Lowerer.emitted`). `say(1) + get(2)?` runs `get(2)` before `say(1)`, and so do a call, an array literal
  and `c ? get(3)? : 0`; the first use of `local t: T` in a branch does it too. An operand has to run its statements
  where it stands. A second bug: `Names()` with `type Names = Vec<String>` has the type `void` and makes no object;
  only W0772 hints at it, and the program crashes.
- 1.1 Loops the others run in vectors or with fewer instructions: sort10/selection 28.2 (C++ 7.6), the index of the
  minimum in vectors; dp/knapsack 9.1 (4.1), a store that has to be proved safe without its condition;
  primes/sieve 52 (26.9), the push loop and the count; hash/splitmix64 21 (15.4); numeric/mandelbrot 44 (34.6);
  strings/naive 20.5 (17.7); memory/sum-rows 26 (23.5).
- 1.2 `Vec` and `String`: vec/struct-vec 10.7 (C 8.7) and vec/push-grow 16.6 (14.1), more page faults than C
  (`LARGE_SIZE` of the xl-std allocator at 1 MB may give 1 ms of struct-vec, nothing of push-grow); vec/string-build 34.1 with the next std (30), no cause
  proved; vec/insert-front 54.3 (51.4); vec/reverse 20.9 (18.6).
- 1.3 Sorting: sort10/std-sort 23.4 (Rust 13.4), about 12 instructions an element in the partition
  against 7; merge 66 to 68 (47.5), its branch on the comparison: the form with selects takes 54 by hand, which needs a
  branch with loads, a store and two counters made into selects; comb 79 to 80 (63.8), heap 54.3 (46.9) and shell 84
  (79), no cause proved; radix 4.2 (3.8).
- 1.4 `HashMap`: lookup-hit 94.8 (Rust 58.9, C 30), string-keys 79.7 (48), lookup-miss 30.2 (21.6), remove 19.5
  (14.4), insert 34.3 (27.6). A hit takes about 262 instructions, Rust 77: about 200 of them in the caller,
  where the hash is inlined and its constants are made in the loop; `find` saves 10 registers and loads the
  fields of the map again.
  Joining `ror` with the `eor`, `orr` or `and` behind it on arm64 makes lookup-hit 13 percent and sha1 30 percent faster,
  but sha256 33, a chain of hashes 23 and siphash of a long text 29 percent slower: the joined word takes a cycle
  more. It needs a rule that leaves chains alone.
- 1.5 The rest over 1 percent: dp/lcs 46.9 (39.8), graph/dijkstra 24.1 (20.1), graph/union-find 24.1 (20.6),
  graph/bfs-grid 16.6 (14.2), search/binary-search 117 (105), memory/pointer-chase 333 (299), strings/kmp 26.8
  (23.7), memory/memcpy 37.6 (34.2), memory/alloc-small 39.3 (35.4), primes/miller-rabin 49.5 (46.2),
  search/open-addressing 43.7 (41.3), fileio/lines 53.7 (50.7), fileio/small-writes 272 (257).
- Tried without gain: unswitching (no hot loop of bench/cmp or of the compiler has the form), a
  comparison chain as a bit mask (25 to 46), a swap without a branch in comb sort, float constants before the
  loop (numeric/mandelbrot stays at 43 on arm64), 64-byte padding of every innermost loop before the blocks have
  their last place (code 9 to 15 percent larger, comb still off the line), the removal of loops with no effect (xlc and bench/cmp have
  none).

### 2. The Windows MSVC targets

What docs/pc-windows-msvc/docs.md calls "Missing", in this order:

- 2.1 i686: SEH with the SAFESEH handler table, the frame data of the PDB, the C runtime in a DLL, C++ on the
  Universal CRT, the conventions. It waits for 8.1.
- 2.2 Drivers: i686, control flow guard, a load on Windows on Arm.
- 2.3 `/CETCOMPAT`: `try` has to move the shadow stack back. It needs an x64 Windows with shadow stacks to test on.
- 2.4 `thread_local` variables of C++ with a constructor or destructor on the Universal CRT.

### 3. Metaprogramming (docs/metaprogramming.md)

- 3.1 The language docs of attribute functions, compile-time calls and macros (xlang repository), with the
  first release that has them.

### 4. Verification (docs/verification.md)

- 4.1 The language docs of `@proof`, `@unwind`, `__builtin_any`, `assume` and the wrapping builtins (xlang
  repository), with the first release that has them.
- 4.2 `--verify`: a `declare fn` with clauses that takes a pointer (what it may write through it).
- 4.3 Refinement types (`type Index = usize where it < N`), if at all.

### 5. `--serve` and the editor tools

What an item names in `xl` or xl-lsp is done in their repositories and needs a release of xlc.

- 5.1 The first check of a server sums up all functions of a program with a lent `switch`, for the checks after it
  (src/lower/lent.xl `checkLentWhole`): on xlc itself about 13 percent more instructions than `--check`. A small
  program shows none. Making the sums when the server is idle would hide it.
- 5.2 `xl env --json` names the roots that are the program's own and whether the cache is off, so that xl-lsp
  and `xl build` give xlc the same options (xlang repository).
- 5.3 The release of xl-lsp for `--serve`. It needs xlc 1.0.0-rc.24 or newer.
- 5.4 xl-vscode and xlang-docs follow the package store of `xl` (`$XLANG_HOME/pkg`), with the `xl` release
  that has it.
- 5.5 `--serve`, each as a request that answers with edits or rows, in this order:
  - a name that is not in scope: its `import` as a row of `complete` and as a fix; removal and order of imports;
  - missing cases of a `switch`, missing fields of a literal, the empty methods of an `impl`;
  - where values are dropped and moved: a hint at the end of the block and at the move, as the lowering knows it;
  - the code a macro or an attribute function expands to, as text;
  - extract a variable or a function, put a call or a local in its place, write the inferred type;
  - `expr.if`, `expr.switch`, `expr.for`, `expr.print` as rows of `complete`;
  - the `@test`, `@proof` and entry functions of a file with their places, to run them from the editor;
  - why a function is slow at `-O3`: what was not inlined, bounds checks and allocations that stay;
  - the nodes around a place, from the word to the declaration, to widen a selection;
  - the machine code of a function.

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
