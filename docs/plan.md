# Plan

What is left to build, in the order it is built. Each step lands with the tests that fail without it
and keeps the self-host fixpoint (docs/harness.md). A finished step is deleted from this file.

Until the stable v1 release xlc keeps no backward compatibility: the stdlib and the tools around the
compiler follow it, and no step here waits for them.

## Targets

- Generated code after step 6: no `bench compare` case slower than 3x Rust at `-O3`, except the loops
  step 7 vectorizes (matmul, sum-rows, index-sum). After step 7: none slower than 2x.
- Against Rust on 2026-12-22 (macOS arm64, 3 runs), the cases over 3x: vec/clone 11.6x,
  hashmap/lookup-miss 9.3x, std-sort 8.2x, hashmap/lookup-hit 6.0x, matmul-f64 6.0x, hashmap/remove
  5.3x, vec/push-grow 4.9x, sum-rows 4.6x, vec/string-build 4.5x, hashmap/string-keys 4.1x,
  matmul-u64 3.8x, hashmap/iterate 3.6x, vec/push-reserved 3.4x, hashmap/insert 3.2x, vec/pop-all
  3.1x.
- Build speed: hello world under 150 ms at `-O0`; the self-build under 1.5 s at `-O0` and under 3 s
  at `-O3`. Measured on macOS arm64 before HIR lowering ran on several threads
  (docs/parallel-hir.md): hello world 130 ms, the self-build 2.2 s at `-O0` and 2.9 s at `-O3`.

## Steps

Each step of 1 to 7 adds MIR or unit tests, e2e programs whose results it must not change, and a
`bench compare` run.

### 1. Register allocation

- x86-64: float locals live in xmm registers instead of as bits in general ones.
- arm64 passes call arguments straight in x0-x7.
- arm32 and i686 get the linear scan of arm64 and x86-64 (src/codegen/common/regalloc.xl).

### 2. Build speed

- Measure again per phase (`--time-passes`) at `-O0` and `-O3`, then take the largest costs first until
  the build speed targets hold.
- HIR: primitive types are made once per module, not for each use (docs/parallel-hir.md, "Open");
  lowering and analysis do less work per body.
- MIR: the passes of src/mir/opt share their analyses (use counts, dominators, facts) instead of
  computing them again. Skipping a pass on an unchanged body gave no gain: almost every round changes
  every body.
- The output does not change: the same bytes before and after, for every target.

### 3. Instruction selection

- arm64: `ccmp` for `&&` and `||`; `tbz` (it reaches only 32 KiB, so it needs a fallback).
- A frame with no slots and no saves keeps no `sub sp`.
- A peephole pass over the machine code.

### 4. Loops and memory

- Bounds checks bce cannot remove are hoisted out of loops when the loop bound proves them;
  differences `x - c` get facts.
- Loads move out of loops whose stores surely go elsewhere; calls that write no memory keep what is
  known. No type-based aliasing: a program may read memory at another type.
- Dead code elimination after each round.

### 5. Calls

- Shrink wrapping: register saves move to the path that needs them. `Vec.reserve` saves the registers
  of its copy loop on every call, also when it returns at once.
- Tail calls as jumps.

### 6. Small selections

- arm32 copies several words at once.
- x86-64 selects a sum with `lea` and `cmov` (`add` changes the flags).
- Divisions of 64-bit values by a constant: they need the high half of a product in the MIR.

### 7. `-O3` passes

- Unrolling of small loops with a known or bounded trip count; induction variable simplification.
- Vectorization of simple loops (element-wise arithmetic, reductions) with NEON on arm64 and SSE2
  (AVX2 with `--cpu`) on x86-64; then straight-line (SLP) vectorization.

### 8. Metaprogramming

- docs/metaprogramming.md, "Plan".

### 9. Verification

- docs/verification.md, "Phases".

## On hold

Each starts only when the user says so.

- Inliner: a cost model (size of the callee, constant arguments, call in a loop) in place of the fixed
  limits of src/mir/opt/inline.xl, a larger budget at `-O3`, and the `@inline` and `@noinline`
  attributes (a language change in the xlang repository first).
- A test that runs a debugger on Windows arm64: it needs a released xlc for that host.

## Backlog

Not scheduled.

- The Windows MSVC targets: docs/pc-windows-msvc/plan.md.
