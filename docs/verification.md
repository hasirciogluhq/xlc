# Verification

Contracts and the proofs built on them, for the programs xlc compiles. Decided with the user on
2026-12-21. Tests check some inputs; a proof checks every input, or gives one input that fails.
What is left to build is in docs/plan.md, "Verification".

Proving xlc itself correct is out of scope; the cheap form of it (translation validation of the MIR
passes) MAY come once the solver exists.

## Decisions

- One contract syntax serves everything: run-time checks, bounded model checking and deductive
  proofs read the same clauses.
- The clauses are contextual words: `requires`, `ensures`, `invariant` and `decreases` mean
  something only where a clause may stand, so a local of that name still compiles. No edition
  is needed.
- xlc embeds no external solver: the compiler is written in xlang. Model checking brings a CDCL
  SAT solver written in xlang, and bit-vector queries are bit-blasted to it. Deductive proofs write
  the verification conditions it cannot decide as SMT-LIB2 (`--emit=smt2`); the `xl` tool runs Z3
  or CVC5 on them. xlc runs no solver process.
- The verifier knows no library type. A proof shows that the registered `panic` role is never
  called; a stdlib `assert`, a bounds check and a failed contract are all such calls.
- Under `--verify` an integer overflow is a proof obligation, as in Kani and SPARK. Code that
  means to wrap says so with a wrapping operation.
- Contracts of a `declare fn`, `syscall` and `asm` are assumed, not proved: they are the trusted
  base.

## Contracts checked at run time (phase 0)

The clauses as they are (src/lower/contracts.xl; tests test/unit/contracts.test.xl and
test/unit/diag/contracts*.xl).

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
  them; a proof reads them in clauses as quantifiers.
- `--contracts=check|off`: `check` (the default) lowers each clause to a test that calls the
  `panic` role with the clause and its position; `off` lowers nothing and keeps no ghost code.
