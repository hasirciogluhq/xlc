# Verification

Contracts and the proofs built on them, for the programs xlc compiles. Decided with the user on
2026-12-21. Tests check some inputs; a proof checks every input, or gives one input that fails.
The phases are in the order they are built; each lands with the tests that fail without it and
keeps the self-host fixpoint (docs/harness.md). It is a track of its own, beside docs/plan.md.

This plan is about the programs xlc compiles. Proving xlc itself correct is out of scope; the
cheap form of it (translation validation of the MIR passes with the solver of phase 2) MAY come
after phase 2.

## Decisions

- One contract syntax serves every phase: run-time checks, bounded model checking and deductive
  proofs read the same clauses.
- The clauses are contextual words: `requires`, `ensures`, `invariant` and `decreases` mean
  something only where a clause may stand, so a local of that name still compiles. No edition
  is needed.
- xlc embeds no external solver: the compiler is written in xlang. Phase 2 brings a CDCL SAT
  solver written in xlang, and bit-vector queries are bit-blasted to it. Phase 3 writes the
  verification conditions it cannot decide as SMT-LIB2 (`--emit=smt2`); the `xl` tool runs Z3
  or CVC5 on them. xlc runs no solver process.
- The verifier knows no library type. A proof shows that the registered `panic` role is never
  called; a stdlib `assert`, a bounds check and a failed contract are all such calls.
- Under `--verify` an integer overflow is a proof obligation, as in Kani and SPARK. Code that
  means to wrap says so with a wrapping operation.
- Contracts of a `declare fn`, `syscall` and `asm` are assumed, not proved: they are the trusted
  base.

## Phases

### 0. Contracts checked at run time

Status: done (src/lower/contracts.xl; tests test/unit/contracts.test.xl and
test/unit/diag/contracts*.xl). A failing clause is checked by diag tests through compile-time
evaluation (E0783) instead of e2e programs.

- Function clauses between the signature and the body:

  ```xlang
  fn isqrt(n: u32) -> u32
      requires n < 1000000
      ensures result * result <= n
  {
      ...
  }
  ```

- `requires e`: checked on entry, after the parameters are bound.
- `ensures e`: checked at each `return`, with `result` naming the returned value. `old(e)` is
  the value of `e` on entry.
- Loop clauses after the loop header: `invariant e` is checked before each test of the
  condition; `decreases e` is checked to fall and to stay at or above zero on each iteration.
- `invariant e` in a class: checked on the return of `init` and of each other method but
  `drop`, after its `ensures`; not on entry and not in a closure. Only a class's own module
  lowers its methods with the clauses.
- `ghost fn`: a function only clauses and other ghost functions may call (E0789 elsewhere).
- `forall i in a..b { e }` and `exists i in a..b { e }` (and `a..=b`): `bool` expressions over
  an integer range, lowered to a loop that stops at the first answer. Any expression may use
  them; phases 2 and 3 read them in clauses as quantifiers.
- `--contracts=check|off`: `check` (the default) lowers each clause to a test that calls the
  `panic` role with the clause and its position; `off` lowers nothing and keeps no ghost code.
- Tests: unit programs whose clauses hold; diag tests whose clauses fail at compile time
  (E0783), and for the misuse of `result`, `old` and ghost code.

### 1. Property-based testing

- Generators and shrinking in std/testing (xl-std repository, not here), with the clauses of
  phase 0 as the oracle. xlc does not change.

### 2. Bounded model checking: `xlc --verify`

- `src/verify/`: the MIR of each `@proof fn` and of the functions it reaches is turned into a
  bit-vector formula. Loops are unrolled up to `--unwind N` (or `@unwind(N)` on the loop's
  function); a loop that may run longer is reported, not assumed.
- `__builtin_any<T>()` gives an unconstrained value; `assume(e)` restricts the paths. Both are
  language changes in the xlang repository first.
- The obligations: no call of the `panic` role (asserts, bounds, division by zero, failed
  clauses), no integer overflow, no dereference of nil.
- The memory model follows the byte layout of src/codegen/common/layout.xl, as the interpreter
  (src/interp) does: scalars and control flow first, then arrays, structs and slices, then the
  heap (`new`, `delete`).
- A failed obligation is an error with a counterexample: the value of each `any` and the path.
- The solver: CDCL with watched literals, restarts and clause learning, in src/verify/sat.
- Tests: unit programs proved and refuted per obligation; the solver on a fixed set of CNF
  instances.

### 3. Deductive proofs

- Verification conditions by weakest precondition over the MIR, modular: a call is replaced by
  the callee's clauses. Loops need `invariant` and `decreases`.
- Conditions without quantifiers go to the solver of phase 2; the others are written with
  `--emit=smt2` for an external solver.
- Proven `requires` facts feed the bounds-check elimination of src/mir/opt/bce.xl.

### 4. Refinement types

- `type Index = usize where it < N`, as sugar over the clauses. Later, if at all.
