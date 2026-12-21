# Plan

What is left to build: the speed of the code xlc generates, debug info and panic backtraces.
Decided with the user on 2026-12-11. The steps are in the order they are built; each step lands
with the tests that fail without it and keeps the self-host fixpoint (docs/harness.md). A finished
step is deleted from this file; the numbers of the others stay, as other documents name them.
Steps 1 to 3 (optimization levels, build speed) are done.

The compiler comes first. Until the stable v1 release xlc keeps no backward compatibility, and
the `xl` tool (xlang repository) is changed to fit once the compiler is good enough.

Tracks of their own: docs/verification.md (contracts and proofs), docs/metaprogramming.md (macros
and attribute functions), docs/pc-windows-msvc/plan.md (the Windows MSVC targets; its phase 2
lands before step 6, its phase 8 is step 9).

## Targets

- Build speed: hello world under 150 ms at `-O0`; the self-build under 1.5 s at `-O0` and under
  3 s at `-O3`. Measured on macOS arm64 before HIR lowering ran on several threads
  (docs/parallel-hir.md): hello world 130 ms, the self-build 2.2 s at `-O0` and 2.9 s at `-O3`.
- Generated code after step 4: no `bench compare` case slower than 3x Rust at `-O3`, except the
  loops step 10 vectorizes (matmul, sum-rows, index-sum). After step 10: none slower than 2x.
- The base is bench/history/rc13, 1x to 14x slower than Rust and Go. Worst: matmul-f64 13.9x,
  vec/clone 12.5x, vec/index-sum 11.4x, hashmap/lookup-miss 11.1x, vec/pop-all 8.5x, std-sort
  8.4x, memmove 8.2x, vec/string-build 7.4x, vec/push-grow 6.7x, hashmap/lookup-hit 6.4x.

## Decisions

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
- `xl` profiles (xlang repository, later):
  - `dev` (default for `build`, `run`, `test`): `-O0 -g2`.
  - `release` (`--release`, the same as `--profile release`): `-O3 -g0`.
  - `xlang.toml` may set `[profile.dev]`, `[profile.release]` and named profiles
    (`[profile.NAME]` with `inherits = "release"` or `"dev"`), each with `opt = 0..3` and
    `debug = 0..2`; `--profile NAME` picks one.
  - xl passes `-O<n> -g<n>`, takes the debug file (`.dSYM`, `.pdb`) along with the output, and
    keeps a prebuilt unit of the stdlib per target and configuration (`--unit`).

## Steps

### 4. Speed of the generated code

In order of the gain the benchmarks show:

- Inliner: a cost model (size of the callee, constant arguments, call in a loop) in place of the
  fixed limits of src/mir/opt/inline.xl, and the `@inline` and `@noinline` attributes (a language
  change in the xlang repository first).
- Register allocation: x86-64 keeps values in registers instead of the accumulator model, so
  short ranges also take rsi, rdi and r8-r11; arm64 passes call arguments straight in x0-x7;
  arm32 and i686 get the linear scan of arm64 and x86-64 (src/codegen/common/regalloc.xl).
- Instruction selection: x86-64 `[base + index * scale + disp]` operands and register sources
  for the left operand; arm64 `ccmp` for `&&` and `||`, `tbz`; a frame with no slots and no saves
  keeps no `sub sp`; then a peephole pass over the machine code.
- Memory operations: copies of structs and arrays, `Vec` clone, insert and remove become memcpy
  and memmove with the widest loads the target has; small copies of a known size are inlined.
- Bounds checks: a range analysis (Go's `prove`) proves indexes that are sums or indexes into
  fields; checks that cannot be removed are hoisted out of loops when the loop bound proves
  them.
- Redundancy: load and store forwarding across blocks; type-based alias analysis so LICM and GVN
  can move loads past stores to other types; dead code elimination after each round.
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
- ELF linker: keeps and relocates the debug sections. Mach-O linker: writes the `.dSYM` bundle.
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

`-O3` runs the passes of `-O2` today; what costs build time for speed comes here.

- Loop unrolling of small loops with a known or bounded trip count; induction variable
  simplification.
- Vectorization of simple loops (element-wise arithmetic, reductions, copies) with NEON on arm64
  and SSE2 (AVX2 with `--cpu`) on x86-64; then straight-line (SLP) vectorization.
- A larger inline budget.
- Tests: MIR and e2e tests per pass; `bench compare` matmul, sum-rows and index-sum.

### 11. Variables in optimized code

- `-g2` at `-O1`..`-O3`: location lists for values that move between registers and slots, and
  "optimized out" for values that no longer exist. Inlined frames as inlined subroutines
  (DWARF) and inlinee lines (CodeView).
