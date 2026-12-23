# Plan

The one plan of this repository: what is left to build, in the order it is built. A finished item is
deleted from this file. No other document holds steps, tasks or progress.

- Each step lands with the tests that fail without it and keeps the self-host fixpoint
  (docs/harness.md).
- Generated code MUST be at most 1 percent slower than the fastest other language in every case of
  `bench_langs` (docs/quick.md).
- The steps are taken in the order of their dependencies, not of their numbers: the selectors first (steps 5
  and 6), then the MIR passes (inliner, steps 4 and 7), then what is built on them (steps 8 and 9).
- The stdlib is not changed for now: what steps 8 and 9 name in xl-std waits.
- Until the stable v1 release xlc keeps no backward compatibility.
- macOS and Windows x86-64 are built and tested locally in every step: macOS arm64, macOS x86-64 under
  Rosetta, Windows x86-64 with `cxrun`. Windows arm64 is written with them and runs only in CI. i686,
  arm32 and Linux follow in step 10. CI is the last check.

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
- Generated code at `-O3` against Rust, the cases over 3x: vec/clone 11.6x, hashmap/lookup-miss 9.3x,
  std-sort 8.2x, hashmap/lookup-hit 6.0x, matmul-f64 6.0x, hashmap/remove 5.3x, vec/push-grow 4.9x,
  sum-rows 4.6x, vec/string-build 4.5x, hashmap/string-keys 4.1x, matmul-u64 3.8x, hashmap/iterate
  3.6x, vec/push-reserved 3.4x, hashmap/insert 3.2x, vec/pop-all 3.1x. Target: none over 3x after step
  6 but the loops step 7 vectorizes, none over 2x after step 7.

## Steps

### 4. Loops and memory

- Bounds checks bce cannot remove leave the loop when the loop bound proves them; differences `x - c`
  get facts.
- Loads leave loops whose stores surely go elsewhere; calls that write no memory keep what is known. No
  type-based aliasing: a program may read memory at another type.
- Dead code elimination after each round.

### 5. Calls

- Shrink wrapping. arm64 (not Windows) tests and returns before the prolog; x86-64 and Windows arm64 do not
  yet, and a slow path in the middle of a function still saves its registers at the start.
- Tail calls as jumps, and a recursion whose result is added to (`f(n - 1) + f(n - 2)`) as a loop.
- Inliner: a cost model (size of the callee, constant arguments, call in a loop) in place of the fixed
  limits of src/mir/opt/inline.xl, a larger budget at `-O3`, and `@inline` and `@noinline` (a language
  change in the xlang repository first).

### 6. Small selections

- x86-64 selects a sum with `lea` and `cmov`, and two locals with one test, as arm64 does.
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
- Windows on arm64 and i686: what steps 1 to 9 changed still has to be run; what fails is fixed.
- Linux on x86-64, arm64, i686 and arm32: what steps 1 to 9 changed is checked and fixed.

### 11. CI

- One full CI run on every host; what fails is fixed until it is green.

## On hold

Each starts only when the user says so.

- A debugger test on Windows arm64: it needs a released xlc for that host.

## Backlog

Not scheduled.

- The Windows MSVC targets: every "Missing" of docs/pc-windows-msvc/docs.md. The order: the file layouts
  written down first, sysroot and CRT modes, x86-64 unwind data, SEH `try` and panics, image and object
  parity, own import tables, security features, drivers, the PDB comparison, i686, C++ exceptions.
