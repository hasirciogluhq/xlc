# Plan

The one plan of this repository: what is left to build, in the order it is built. A finished item is
deleted from this file. No other document holds steps, tasks or progress.

- Each step lands with the tests that fail without it and keeps the self-host fixpoint
  (docs/harness.md).
- Until the stable v1 release xlc keeps no backward compatibility.
- macOS comes first: steps 1 to 9 are built and tested on macOS arm64, and on macOS x86-64 under
  Rosetta. The other systems and CPUs follow in step 10, and CI is looked at after that.

## Measurements

macOS arm64, 2026-12-22.

| Build | Now | Target |
|---|---|---|
| hello world `-O0` | 0.12 s | 0.08 s |
| self-build `-O0` | 1.3 s | 1.0 s |
| self-build `-O3` | 2.0 s | 1.5 s |

- The self-build at `-O0` by phase: hir 319 ms, load 219, codegen 203, analysis 164, mir 86, link 82,
  opt 46, sema 35. At `-O3` opt takes 709 ms and codegen 272.
- The largest passes at `-O3`, summed over all threads: copy-prop 684 ms, licm 590, bce 524,
  simplify-cfg 461, sroa 401, gvn 344.
- Generated code at `-O3` against Rust, the cases over 3x: vec/clone 11.6x, hashmap/lookup-miss 9.3x,
  std-sort 8.2x, hashmap/lookup-hit 6.0x, matmul-f64 6.0x, hashmap/remove 5.3x, vec/push-grow 4.9x,
  sum-rows 4.6x, vec/string-build 4.5x, hashmap/string-keys 4.1x, matmul-u64 3.8x, hashmap/iterate
  3.6x, vec/push-reserved 3.4x, hashmap/insert 3.2x, vec/pop-all 3.1x. Target: none over 3x after step
  6 but the loops step 7 vectorizes, none over 2x after step 7.

## Steps

### 1. Register allocation

- x86-64: float locals live in xmm registers instead of as bits in general ones.
- arm64: call arguments go straight to x0-x7.

### 2. Build speed

The output stays the same, byte for byte, for every target.

- HIR, the largest phase at `-O0`: `exprType` computes the type of a node again for each caller;
  primitive types are made once per module, not for each use.
- MIR: the passes share use counts, dominators and facts instead of computing them again; copy-prop,
  licm and bce first. Skipping a pass on an unchanged body was tried and gave no gain.
- Load, analysis and codegen: profile each, then take the largest cost.

### 3. Instruction selection

- arm64: `ccmp` for `&&` and `||`; `tbz`, which reaches only 32 KiB and so needs a fallback.
- A frame with no slots and no saves keeps no `sub sp`.
- A peephole pass over the machine code.

### 4. Loops and memory

- Bounds checks bce cannot remove leave the loop when the loop bound proves them; differences `x - c`
  get facts.
- Loads leave loops whose stores surely go elsewhere; calls that write no memory keep what is known. No
  type-based aliasing: a program may read memory at another type.
- Dead code elimination after each round.

### 5. Calls

- Shrink wrapping: register saves move to the path that needs them (`Vec.reserve` first).
- Tail calls as jumps.

### 6. Small selections

- x86-64 selects a sum with `lea` and `cmov`.
- Divisions of 64-bit values by a constant: they need the high half of a product in the MIR.

### 7. `-O3` passes

- Unrolling of small loops with a known or bounded trip count; induction variable simplification.
- Vectorization of simple loops with NEON on arm64 and SSE2 (AVX2 with `--cpu`) on x86-64; then
  straight-line (SLP) vectorization.

### 8. Metaprogramming (docs/metaprogramming.md)

- xl-std: `std/meta` (the description parsed into records, a source builder) and `std/derive` (`eq`,
  `clone`, `debug`, `hash`, `default`).
- `macro` in place of `define` for macros, so `define` means a constant only; a variadic last macro
  parameter (`items: expr...`) and a splice loop over it.
- Rounds of attribute expansion (limit 8); attribute calls cached in units and the incremental build,
  keyed by the function's deep hash, the description and the arguments.
- Function-like compile-time macros (`@macro fn sql(input: str) -> str`, called `sql!(...)`); attribute
  expansion on several threads, joined in module order.
- The language docs of attribute functions, compile-time calls and macros (xlang repository).

### 9. Verification (docs/verification.md)

- Property-based testing: generators and shrinking in std/testing (xl-std), the clauses as the oracle.
- Bounded model checking, `xlc --verify` (src/verify): the MIR of each `@proof fn` and of what it
  reaches becomes a bit-vector formula. Loops unroll up to `--unwind N` or `@unwind(N)`; a loop that may
  run longer is reported. `__builtin_any<T>()` and `assume(e)` come first, in the xlang repository. It
  proves that no `panic` role is called, no integer overflows and no nil is read; a failure is an error
  with a counterexample. The memory model follows src/codegen/common/layout.xl, as src/interp does:
  scalars and control flow first, then arrays, structs and slices, then the heap.
- The solver: CDCL with watched literals, restarts and clause learning (src/verify/sat).
- Deductive proofs: weakest preconditions over the MIR, a call replaced by its clauses; what the solver
  cannot decide goes out with `--emit=smt2`. Proven `requires` facts feed bce.
- Refinement types (`type Index = usize where it < N`), if at all.

### 10. The other systems and CPUs

- arm32 and i686: the linear scan of arm64 and x86-64 (src/codegen/common/regalloc.xl).
- arm32 copies several words at once.
- Windows: the unit and e2e tests of steps 1 to 9 run locally with `cxrun`; what fails is fixed.
- Linux on x86-64, arm64, i686 and arm32: what steps 1 to 9 changed is checked and fixed.

### 11. CI

- One full CI run on every host; what fails is fixed until it is green.

## On hold

Each starts only when the user says so.

- Inliner: a cost model (size of the callee, constant arguments, call in a loop) in place of the fixed
  limits of src/mir/opt/inline.xl, a larger budget at `-O3`, and `@inline` and `@noinline` (a language
  change in the xlang repository first).
- A debugger test on Windows arm64: it needs a released xlc for that host.

## Backlog

Not scheduled.

- The Windows MSVC targets: every "Missing" of docs/pc-windows-msvc/docs.md. The order: the file layouts
  written down first, sysroot and CRT modes, x86-64 unwind data, SEH `try` and panics, image and object
  parity, own import tables, security features, drivers, the PDB comparison, i686, C++ exceptions.
