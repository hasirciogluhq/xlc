# Plan

What is left to build: the speed of the code xlc generates.
Decided with the user on 2026-12-11. The steps are in the order they are built; each step lands
with the tests that fail without it and keeps the self-host fixpoint (docs/harness.md). The text of a
finished step is deleted from this file; the numbers of the others stay, as other documents name them.

State on 2026-12-22:

| Step | State |
|---|---|
| 1 to 3. Optimization levels, build speed | done |
| 4. Speed of the generated code | in part, see below |
| 5. Source positions in the machine code | done |
| 6. Panic backtraces | done |
| 7 to 9. DWARF, CodeView and PDB | done |
| 10. `-O3` passes | copies and fills are done, the rest not started |
| 11. Variables in optimized code | done |

Until the stable v1 release xlc keeps no backward compatibility: the stdlib and the tools around the
compiler follow it, and no step here waits for them.

Tracks of their own: docs/verification.md (contracts and proofs), docs/metaprogramming.md (macros
and attribute functions), docs/pc-windows-msvc/plan.md (the Windows MSVC targets; its phase 8
is step 9).

## Targets

- Build speed: hello world under 150 ms at `-O0`; the self-build under 1.5 s at `-O0` and under
  3 s at `-O3`. Measured on macOS arm64 before HIR lowering ran on several threads
  (docs/parallel-hir.md): hello world 130 ms, the self-build 2.2 s at `-O0` and 2.9 s at `-O3`.
- Generated code after step 4: no `bench compare` case slower than 3x Rust at `-O3`, except the
  loops step 10 vectorizes (matmul, sum-rows, index-sum). After step 10: none slower than 2x.
- Against Rust on 2026-12-22 (macOS arm64, 3 runs), the cases over 3x: vec/clone 11.6x,
  hashmap/lookup-miss 9.3x, std-sort 8.2x, hashmap/lookup-hit 6.0x, matmul-f64 6.0x, hashmap/remove
  5.3x, vec/push-grow 4.9x, sum-rows 4.6x, vec/string-build 4.5x, hashmap/string-keys 4.1x,
  matmul-u64 3.8x, hashmap/iterate 3.6x, vec/push-reserved 3.4x, hashmap/insert 3.2x, vec/pop-all
  3.1x.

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
- On 64-bit targets divide (src/mir/opt/divide.xl) turns divisions by a constant into multiplies and
  loop-constants (src/mir/opt/constants.xl) builds wide constants once, before the loop.
- arm64 computes in the register of the result, picks a sum with `csel` and saves registers in pairs.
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
- Memory operations: arm32 copies several words at once.
- Selects: x86-64 has no sums in a `cmov` (its `add` changes the flags; `lea` does not).
- Divisions of 64-bit values by a constant: they need the high half of a product in the MIR.
- Bounds checks: checks bce cannot remove are hoisted out of loops when the loop bound proves them;
  differences `x - c` get facts.
- Redundancy: loads out of loops whose stores surely go elsewhere; calls that write no memory keep
  what is known; dead code elimination after each round. No type-based aliasing: a program may read
  memory at another type.
- Control flow: tail calls as jumps.
- Hot paths of a function with a cold loop: `Vec.reserve` saves the registers of its copy loop on every
  call, also when it returns at once. The saves move to the path that needs them (shrink wrapping).
- Tests: MIR tests per pass; e2e programs whose results the passes must not change; `bench
  compare` per step into bench/history.

### 7 to 11. Debug information, what is left

- No test runs a debugger on Windows arm64: it needs a released xlc for that host.
- The PDB is not compared with the one of cl.exe (docs/pc-windows-msvc/plan.md phase 8).

### 10. `-O3` passes

What costs build time or size for speed comes here. Done: widen (src/mir/opt/widen.xl), loops that copy
or fill memory move 32 bytes per turn.

- Loop unrolling of small loops with a known or bounded trip count; induction variable
  simplification.
- Vectorization of simple loops (element-wise arithmetic, reductions) with NEON on arm64
  and SSE2 (AVX2 with `--cpu`) on x86-64; then straight-line (SLP) vectorization.
- A larger inline budget.
- Tests: MIR and e2e tests per pass; `bench compare` matmul, sum-rows and index-sum.
