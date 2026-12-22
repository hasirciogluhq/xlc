# Plan

What is left to build: the speed of the code xlc generates and panic backtraces.
Decided with the user on 2026-12-11. The steps are in the order they are built; each step lands
with the tests that fail without it and keeps the self-host fixpoint (docs/harness.md). The text of a
finished step is deleted from this file; the numbers of the others stay, as other documents name them.

State on 2026-12-22:

| Step | State |
|---|---|
| 1 to 3. Optimization levels, build speed | done |
| 4. Speed of the generated code | in part, see below |
| 5. Source positions in the machine code | done |
| 6. Panic backtraces | the compiler side is done; xl-std waits for a release |
| 7 to 9. DWARF, CodeView and PDB | done |
| 10. `-O3` passes | not started |
| 11. Variables in optimized code | done |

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

Done:

- Switches become jump tables and compare trees (src/codegen/common/switch.xl); `&&` and `||`
  branch straight to their sides; a loop tests at its bottom; the blocks of one path lie together.
- bce (src/mir/opt/bce.xl) proves masks, remainders, shifts, sums and repeated accesses, and
  decides the branches its facts prove.
- gvn forwards loads and stores across blocks (src/mir/opt/gvn.xl); licm moves loads out of loops
  that write no memory (src/mir/opt/loops.xl).
- Copies and zero blocks of structs and arrays move 32 bytes per turn on arm64 and x86-64.
- x86-64, i686 and arm32 use operands in place: memory, immediates and register locals.
- Only the locals a landing pad names stay in memory, not every local of the function.

Left, in order of the gain the benchmarks show:

- Inliner: a cost model (size of the callee, constant arguments, call in a loop) in place of the
  fixed limits of src/mir/opt/inline.xl, and the `@inline` and `@noinline` attributes (a language
  change in the xlang repository first). On hold: starts only when the user says so.
- Register allocation: x86-64 keeps values in registers instead of the accumulator model, so
  short ranges also take rsi, rdi and r8-r11; arm64 passes call arguments straight in x0-x7;
  arm32 and i686 get the linear scan of arm64 and x86-64 (src/codegen/common/regalloc.xl).
- Instruction selection: arm64 `ccmp` for `&&` and `||`, `tbz` (it reaches only 32 KiB, so it needs
  a fallback); a frame with no slots and no saves keeps no `sub sp`; then a peephole pass over the
  machine code.
- Memory operations: loops that copy or move elements (`Vec` clone, insert and remove) become
  memcpy and memmove; arm32 copies several words at once.
- Bounds checks: checks bce cannot remove are hoisted out of loops when the loop bound proves them;
  differences `x - c` get facts.
- Redundancy: loads out of loops whose stores surely go elsewhere; calls that write no memory keep
  what is known; dead code elimination after each round. No type-based aliasing: a program may read
  memory at another type.
- Control flow: tail calls as jumps.
- Two cases got slower and wait for a look: vec/pop-all (67 to 86 ms when locals left memory) and
  hashmap/iterate (about 5% since licm moves loads).
- A `bench compare` run of today's compiler: the numbers under "Targets" are of rc13.
- The stdlib (xl-std repository, not here): a SwissTable `HashMap`, pdqsort for `sort`, `Vec`
  growth and `String` building without extra copies. Listed because the benchmarks above
  measure them too.
- Tests: MIR tests per pass; e2e programs whose results the passes must not change; `bench
  compare` per step into bench/history.

### 6. Panic backtraces

The compiler side is done: the table, its two builtins and `--backtrace=off` (docs/codegen.md
"Backtrace table"). Left, in the xl-std repository, once a released xlc has the builtins:

- `panic` with no `try` around it walks the frame-pointer chain its unwinder already walks and
  prints one line per frame: function, file:line. Frames outside xlang code print their address.

### 7 to 11. Debug information, what is left

- A variable whose value became a constant shows as optimized out; it can have a constant location.
- No test runs a debugger on Windows arm64: it needs a released xlc for that host.
- The PDB is not compared with the one of cl.exe (docs/pc-windows-msvc/plan.md phase 8).

### 10. `-O3` passes

`-O3` runs the passes of `-O2` today; what costs build time for speed comes here.

- Loop unrolling of small loops with a known or bounded trip count; induction variable
  simplification.
- Vectorization of simple loops (element-wise arithmetic, reductions, copies) with NEON on arm64
  and SSE2 (AVX2 with `--cpu`) on x86-64; then straight-line (SLP) vectorization.
- A larger inline budget.
- Tests: MIR and e2e tests per pass; `bench compare` matmul, sum-rows and index-sum.
