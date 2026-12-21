# Plan

Build speed, the speed of the code xlc generates, optimization levels, debug info and panic
backtraces. Decided with the user on 2026-12-11. The steps are in the order they are built; each
step lands with the tests that fail without it and keeps the self-host fixpoint
(docs/harness.md).

Until the stable v1 release xlc keeps no backward compatibility: its options change as this plan
needs, and the `xl` tool (xlang repository) is changed to fit.

Contracts and proofs are a separate track: docs/verification.md.

## Where we stand

Measured 2026-12-11 on macOS arm64 (build/xlc at e89c97e, `--time-passes`, `sample`):

- Hello world at `-O0`: 658 ms (load 160, hir 226, mir 139, analysis 78, codegen 34). Rust and
  Go build it in 100 to 200 ms. Every program loads, checks and lowers the whole stdlib, and
  the prune throws most of it away afterwards.
- The compiler building itself: 3.2 s at `-O0`, 5.4 s at `-O2`. At `-O2` the optimizer is 2.0 s;
  the inliner spends 289 ms and changes 1 body; copy-prop 341 ms, simplify-cfg 273 ms.
- Everything runs on one thread.
- Hot spots of the self-build: the heap allocator (`Allocator.alloc`, `free`), `Vec.reserve`,
  `String.append`, string hashing (`rapidhash`, `StrIndex.slotOf`), `ScopeStack.lookup`,
  `findField`, `regalloc.allocate`, the CFG use counts of the passes, and `bigintPow` under the
  lexer's float literal parser.
- Generated code (bench/history/rc13, `bench compare`): 1x to 14x slower than Rust and Go. Worst:
  matmul-f64 13.9x, vec/clone 12.5x, vec/index-sum 11.4x, hashmap/lookup-miss 11.1x,
  vec/pop-all 8.5x, std-sort 8.4x, memmove 8.2x, vec/string-build 7.4x, vec/push-grow 6.7x,
  hashmap/lookup-hit 6.4x.

Targets for the end of steps 1 to 4: hello world under 150 ms at `-O0`; the self-build under
1.5 s at `-O0` and under 3 s at `-O3`; no `bench compare` case slower than 3x Rust at `-O3`,
except the loops step 10 vectorizes (matmul, sum-rows, index-sum). At the end of step 10: no
case slower than 2x Rust.

## Status

Measured 2026-12-11 on macOS arm64 after the commits named.

- Step 1 is done (747ce21).
- Step 2 is done:
  - 05da8ec: scopes, imported names and function keys looked up by hash; the class of a type
    and the spelling of a type made once; Eisel-Lemire for float literals; tokens point into
    the source.
  - 2026-12-21: the type of an expression kept per body until its scope or instance changes
    (lower/typing.xl); the HIR strings in a bump arena (lower/builder.xl); the prune and the
    optimizer find a body or global by hash; the object writers copy a section in one append;
    the use counts and bounds facts of the optimizer filled with memset and memcpy; an item
    knows its instance index; the name interner in 64 locked shards (util/sym.xl).
  - Measured and left as they are (Linux x86-64, callgrind of the self-build): the field and
    method scans (`findField`, `methodsNamed`) under 1% each, as classes have few members;
    skipping a pass on a body no pass changed since its last run gave no measurable gain; the
    register allocator is under 2% at `-O3`. `Vec.push` calls `reserve` on every push, about 9%
    of the `-O3` build; that fast path belongs to the stdlib.
- Step 3 is done:
  - 399f413: an executable lowers a library function only once a lowered body names it.
  - e753608: an executable takes only what it reaches of the units' objects, merged into one.
  - 0f1744f: the unit's ASTs decoded on several threads, `-j N`; the unit read takes
    18 ms.
  - 23e70be: the optimizer's per-body passes on several threads, the compiler's allocator with
    per-thread free lists.
  - c070e9c: the code generators on several threads, every target (docs/codegen.md,
    "Threads").
  - 46a973a: the source files lexed and parsed on several threads, the import graph a wave at a time
    (docs/util.md); a module that names no imported macro is parsed once, not twice.
  - 2026-12-21: the MIR of each body built on several threads; the static analyses per body
    on several threads, their findings merged in body order; the inliner a level of the call
    graph at a time, the bodies of a level on several threads.
  - Tests: the selfhost chain checks that `-j 1` gives stage 3's bytes;
    test/unit/util_parallel.test.xl, test/unit/macro_import.test.xl.
- Hello world at `-O0`: 130 ms from source, 50 ms with the std unit. The self-build from
  source: 2.2 s at `-O0`, 2.9 s at `-O3`. On 8 threads against one: load
  212 ms (510 ms), the optimizer at `-O3` 0.7 s (2.1 s), codegen 212 ms at `-O0` (440 ms) and
  253 ms at `-O3` (838 ms). The largest stage left is HIR lowering, about 1.0 s, on one thread.
- Self-build on Linux x86-64, 4 threads against one (2026-12-21): MIR 329 ms (606 ms), the
  analyses 325 ms (622 ms). The bodies of the modules are lowered to HIR on several threads:
  about 530 ms (1.1 s); HIR lowering in all 1.1 s (1.65 s), of which the join of the fragments
  takes 190 ms and the generic instances 270 ms, both on one thread. docs/parallel-hir.md.

## Decisions

- Metaprogramming (macros, attribute functions, `@derive`) is a separate track:
  docs/metaprogramming.md. It does not depend on the steps here.
- Optimization levels: `-O0`, `-O1`, `-O2`, `-O3`. The default is `-O0`.
- Debug info in the standard format of each target, no format of our own:
  - Linux and the other ELF targets: DWARF 5, in the output file.
  - macOS: DWARF 5 in a `<output>.dSYM` bundle next to the output, which the output's LC_UUID
    names. xlc deletes its intermediate objects, so the bundle is written by xlc's own linker,
    not by `dsymutil`.
  - Windows: CodeView, in a `<output>.pdb` next to the output; the PE debug directory names it
    (RSDS record: GUID, age, path).
- Debug levels: `-g0` none (the default), `-g1` line tables only (file, line and column of each
  instruction, the functions and their ranges), `-g2` full (`-g1` plus variables, parameters and
  types). `-g` is `-g2`.
- Panic backtraces on every target and at every level, independent of `-g`: xlc emits a compact
  run-time table (function ranges, names, file and line deltas) and the stdlib prints the stack
  from it, as Go does with its pclntab. The table is a language-level contract (a builtin, like
  `__builtin_unwindPads`); the compiler knows no stdlib type. `--backtrace=off` leaves the table
  out.
- `xl` profiles (xlang repository, not this one):
  - `dev` (default for `build`, `run`, `test`): `-O0 -g2`.
  - `release` (`--release`, the same as `--profile release`): `-O3 -g0`.
  - `xlang.toml` may set `[profile.dev]`, `[profile.release]` and named profiles
    (`[profile.NAME]` with `inherits = "release"` or `"dev"`), each with `opt = 0..3` and
    `debug = 0..2`; `--profile NAME` picks one.
  - xl passes `-O<n> -g<n>` and takes the debug file (`.dSYM`, `.pdb`) along with the output.
  - xl keeps a prebuilt unit of the stdlib per target and configuration in its cache and passes
    it with `--unit` (step 3).

## Steps

### 1. Optimization levels

- One table maps a level to its MIR pass list (src/mir/opt/index.xl): `-O0` only what code
  generation needs; `-O1` the cheap per-body passes; `-O2` the full pipeline; `-O3` adds the
  passes of step 10 that cost build time for speed (unrolling, vectorization, a larger inline
  budget).
- The backend reads the level: at `-O0` every local keeps its frame slot (what `-g2` needs to
  name a variable's place) and the register allocator is skipped.
- A level outside 0..3 is an error.
- The default becomes `-O0`. The harness builds the compiler at `-O3`; bench and the self-host
  chain name their level.
- Tests: MIR tests per level (test/unit, `--dump-mir`); the self-host fixpoint at `-O0` and
  `-O3`; the e2e suite at its default.

### 2. Build speed: the hot spots

- Memory: arenas in src/util for the data of one phase (tokens, AST, HIR and MIR nodes) freed at
  once; sizes reserved from counts known in advance (tokens from the file size, blocks and
  locals from the HIR); no `String` built on a hot path where a slice or an id does.
- Names: every identifier and path is interned once into an id at lexing; scopes, fields and
  methods are looked up by id in hash maps (`ScopeStack.lookup`, `findField`, `methodsNamed`,
  `entityByQName` are linear or hash strings today).
- Float literals: the Eisel-Lemire fast path, with the big-integer path only for the rare
  literal it cannot decide.
- Optimizer: the analyses a pass reads (use counts, CFG edges, dominator tree, facts) are kept
  per body and rebuilt only when a pass changed the body; a pass skips a body nothing changed
  since its last run; the inliner first collects call sites and costs it can use, so a module
  with nothing to inline costs one scan.
- Backend: the register allocator's live ranges built in one pass over the blocks; the code
  buffers sized from the MIR.
- Tests: `bench` records hello world and the self-build per level in bench/history; a step that
  makes them slower is a regression.

### 3. Build speed: only what is used

- Demand-driven lowering: the roots (entry, exports, hooks) are found after sema; a function
  is lowered to HIR and MIR when something reached calls it, generic instances included. The
  prune after lowering remains for what the optimizer makes unreachable.
- The stdlib as a unit: a program reads the stdlib from a prebuilt unit (docs/units.md) instead
  of its sources; only the signatures and the bodies of generics and inline candidates are read,
  and the objects of the reached functions are taken from the unit. Reading a unit must cost
  less than 20 ms.
- Parallel work: modules are lexed and parsed on several threads; the optimizer runs per body
  on several threads; code generation selects functions on several threads into buffers that
  one pass joins (labels and relocations moved by each buffer's offset). The output is the same
  bytes as with one thread.
- Tests: the self-host fixpoint with one thread and with many; a unit test that the output is
  the same whatever the thread count.

### 4. Speed of the generated code

In order of the gain the benchmarks show:

- Inliner: a cost model (size of the callee, constant arguments, call in a loop), inlining
  across modules (generic `Vec` and `HashMap` methods, small accessors), and the `@inline` and
  `@noinline` attributes (a language change in the xlang repository first).
- Register allocation: x86-64 keeps values in registers instead of the accumulator model, so
  short ranges also take rsi, rdi and r8-r11; arm64 passes call arguments straight in x0-x7;
  arm32 and i686 get the linear scan of arm64 and x86-64 (src/codegen/common/regalloc.xl).
- Instruction selection: x86-64 `[base + index * scale + disp]` operands and register sources
  for the left operand; arm64 scaled register offsets, `madd`/`msub`, `ccmp` for `&&` and `||`,
  `cbz`/`tbz`; `csel`/`cmov` for small `if` expressions; compare and branch fused; a frame with
  no slots and no saves keeps no `sub sp`; then a peephole pass over the machine code.
- Memory operations: copies of structs and arrays, `Vec` clone, insert and remove become memcpy
  and memmove with the widest loads the target has; small copies of a known size are inlined.
- Bounds checks: a range analysis (Go's `prove`) proves indexes that are sums or indexes into
  fields; checks that cannot be removed are hoisted out of loops when the loop bound proves
  them.
- Redundancy: global value numbering of loads inside one expression; load and store
  forwarding; type-based alias analysis so LICM and GVN can move loads past stores to other
  types; dead code elimination after each round.
- Control flow: `switch` and `match` on integers and enum tags as jump tables; tail calls as
  jumps; loop rotation so a loop tests once per iteration.
- The stdlib (xl-std repository, not here): a SwissTable `HashMap`, pdqsort for `sort`, `Vec`
  growth and `String` building without extra copies. Listed because the benchmarks above
  measure them too.
- Tests: MIR tests per pass; e2e programs whose results the passes must not change; `bench
  compare` per step into bench/history.

### 5. Source positions in the machine code

- The HIR span of each statement and expression is carried through MIR into the selectors of
  every backend, so each emitted instruction knows its file, line and column.
- Each object gets one position table per function (code offset to position), the input of
  steps 6, 7 and 9. Inlined code keeps the position of its source and records the call site.
- Tests: unit tests read the table back for small programs at `-O0` and `-O2`.

### 6. Panic backtraces

- xlc writes the run-time table of step 5 into a read-only section of the output and exposes it
  through builtins. The linkers keep it; the table holds code offsets, so it is position
  independent.
- The stdlib (xl-std repository) walks the frame-pointer chain its unwinder already walks and
  prints one line per frame: function, file:line. Frames outside xlang code print their
  address.
- Tests: an e2e program panics three calls deep and checks the printed frames on each OS.

### 7. DWARF line tables (`-g1`) for ELF and Mach-O

- Sections: `.debug_info` (compile unit, one subprogram per function), `.debug_abbrev`,
  `.debug_line` (version 5), `.debug_str`, `.debug_line_str`, `.debug_aranges`; `.debug_frame`
  or `.eh_frame` call frame information for every function.
- ELF linker: keeps and relocates the debug sections. Mach-O linker: writes LC_UUID and the
  `.dSYM` bundle.
- Tests: on the Mac, `lldb` sets a breakpoint at file:line, steps and prints a backtrace with
  lines; `llvm-dwarfdump --verify` passes. CI runs the same with `gdb` on Linux.

### 8. DWARF variables and types (`-g2`)

- Types: integers, floats, bool, pointers, arrays, slices, strings, structs, classes, enums,
  tagged unions, function pointers, generic instances under their instance names.
- Variables and parameters with their frame slots at `-O0`; lexical blocks for scopes.
- Tests: `lldb` prints locals and struct fields at a breakpoint (`frame variable`).

### 9. CodeView and PDB (`-g1`, then `-g2`)

- Objects: `.debug$S` (symbols S_GPROC32, S_FRAMEPROC, C13 line blocks, the file checksum table)
  and `.debug$T` (type records).
- PE linker: merges the type records, writes the PDB (MSF container; the PDB, TPI, IPI and DBI
  streams; the module streams; the global and public symbol streams with their hash tables)
  and the debug directory.
- Tests: `llvm-pdbutil` reads the PDB back (unit test on any OS); CI on Windows runs `cdb` to
  break at file:line and print locals.

### 10. `-O3` passes

- Loop unrolling of small loops with a known or bounded trip count; induction variable
  simplification.
- Vectorization of simple loops (element-wise arithmetic, reductions, copies) with NEON on arm64
  and SSE2 (AVX2 with `--cpu`) on x86-64; then straight-line (SLP) vectorization.
- A larger inline budget and inlining of functions called once.
- Tests: MIR and e2e tests per pass; `bench compare` matmul, sum-rows and index-sum.

### 11. Variables in optimized code

- `-g2` at `-O1`..`-O3`: location lists for values that move between registers and slots, and
  "optimized out" for values that no longer exist. Inlined frames as inlined subroutines
  (DWARF) and inlinee lines (CodeView).

## Windows MSVC target

docs/pc-windows-msvc/plan.md is the road map of the Windows MSVC targets (cross compilation,
SEH, CRT and sysroot, drivers). Its phase 2 lands before step 6; its phase 8 is step 9.

## xl side

Changes in the xlang repository: the profiles after step 1 (opt only), the stdlib unit cache
after step 3, debug levels after step 7, and the `.pdb` after step 9.
