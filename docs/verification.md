# Verification

Contracts and the proofs built on them, for the programs xlc compiles. Decided with the user on
2026-12-21. Tests check some inputs; a proof checks every input, or gives one input that fails.
What is left to build is in docs/plan.md, "Verification".

Proving all of xlc correct is out of scope; the cheap form of it (translation validation of the MIR
passes) MAY come once the solver exists. Single functions of xlc are proved ("Proofs of xlc" below).

## Decisions

- One contract syntax serves everything: run-time checks, bounded model checking and deductive
  proofs read the same clauses.
- The clauses are contextual words: `requires`, `ensures`, `invariant` and `decreases` mean
  something only where a clause may stand, so a local of that name still compiles. No edition
  is needed.
- xlc embeds no external solver: the compiler is written in xlang, and so is its CDCL SAT solver,
  to which bit-vector conditions are bit-blasted. The conditions it cannot decide are written as
  SMT-LIB2 (`--emit=smt2`) for Z3 or CVC5, which the `xl` tool MAY run. xlc runs no solver process.
- The verifier knows no library type. A proof shows that the registered `panic` role is never
  called; a stdlib `assert`, a bounds check and a failed contract are all such calls.
- Under `--verify` an integer overflow is a proof obligation, as in Kani and SPARK. Code that
  means to wrap says so with a wrapping operation.
- A `syscall` and `asm` have no model: a proof that reaches one is not complete. Neither has the code of
  a `declare fn`: its clauses stand for it, and the result of a proof names each one it rests on.
- Floats are those of IEEE 754, not real numbers: a proof about them covers rounding, infinities and
  NaN. The bits of a NaN are left open.
- A proof that is not complete is never reported as one that holds.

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
  them. A proof runs the loop as well, so the range counts against its limit.
- `--contracts=check|off`: `check` (the default) lowers each clause to a test that calls the
  `panic` role with the clause and its position; `off` lowers nothing and keeps no ghost code.
- The optimizer reads the test as any other: after `requires i < 8` an access `v[i]` of eight
  elements has no bounds check (src/mir/opt/bce.xl).

## Proofs

`xlc FILE --verify` proves and writes nothing else (src/verify; tests test/unit/verify_solver.test.xl
and test/unit/diag/verify_*.xl).

```xlang
@proof fn midIsBetween() {
    local a = __builtin_any<u32>()
    local b = __builtin_any<u32>()
    assume(a <= b)
    local m = a + (b - a) / 2
    assert!(a <= m && m <= b)
}
```

- `@proof fn name()` has the form of a test: module level, no generics, parameters or return type
  (E0795). No code calls it (E0727), and an ordinary build does not link it. Its body MAY call
  a `ghost fn`.
- `__builtin_any<T>()` is every value of `T` at once: numbers, `bool`, floats, enums (one of the
  members), and arrays, tuples and structs of them. A type with a pointer or a union is not covered.
- `assume(e)` leaves only the inputs for which `e` holds. A name `assume` in scope hides it. When
  nothing is left, the line of the proof says that no input gets to its end.
- `__builtin_wrappingAdd(a, b)`, `__builtin_wrappingSub` and `__builtin_wrappingMul` are the operators
  that may wrap, in any code.
- The builtins for one instruction of the CPU (src/lower/cpu.xl) are plain operators in a proof. `__builtin_sqrt` has no
  model (E0797), and a `__builtin_mulHigh` of two unknown 64-bit numbers is mostly too hard (E0798).
- Proved are the `@proof` functions of the program's own modules, and each plain function of them
  with an `ensures` that stands alone: plain parameters and result, no parameter changed, and no
  global but `const` used in anything it calls. Its inputs are those `requires` allows. Any other
  function with clauses, a method or a generic one too, is checked where a proof calls it.

- A `declare fn` MAY have clauses. At a call in a proof `requires` is proved, and `ensures` is taken as
  given: the result is any value it allows, a new one at each call. The clauses are taken to say all
  the function does, so one that changes a global of the program MUST NOT have any. The result line of
  the proof ends in "given the clauses of `NAME`". A function that takes or gives a pointer, or has no
  clause, leaves the proof open (E0797). An ordinary build checks the clauses and tests nothing.
- `f32` and `f64` are computed as every target computes them: rounded to nearest, ties to even, with
  subnormals. A division by zero is an infinity or a NaN and no failure. A conversion to an integer
  truncates, gives the nearest bound for a value out of range, and 0 for a NaN; it is no failure
  either. Take NaN out with `assume(x == x)`.

What is proved, for every input: no call of the `panic` role (`assert!`, a clause, an index that
panics), no overflow of `+ - *` and unary `-`, no shift by the width or more, no division by zero,
no access through nil, outside its object, or to memory that is freed or gone with its function, no
second `free`, and no end of a `-> never` function reached.

Results: one line per proof and a count on stdout, and for each condition that is not proved

- E0796: it fails, with the values of a counterexample. Where an `invariant` or the clauses of a call
  were used, the values may be ones only the clauses allow: the clauses say too little.
- E0797: the executor stopped there: a loop or a recursion past the limit, or a form without a
  model (a system call, `asm`, a `declare fn` without clauses or with a pointer, `try`, a pointer from
  nowhere).
- E0798: the solver gave up. Products and divisions of wide unknown numbers are what is hard, and so are
  equations between sums, products or quotients of unknown floats.
- W0776: as E0798, with `--emit=smt2`: the condition is in the output file (`-o`, default
  `NAME.smt2`), one `(check-sat)` each, and `unsat` proves it.
- W0799: the program has nothing to prove. The exit status stays 0.

Options: `--unwind N` (default 32) and `@unwind(N)` on one proof limit how often a loop or a recursion
runs; a loop that only constants drive has no limit. `--solver-conflicts N` (default 50000) limits
the solver per condition; 0 leaves every condition that needs a search.

How it works:

- exec.xl runs the MIR once for all inputs. Values are terms (term.xl) and memory is bytes laid out as
  the target lays them out (store.xl). Paths that meet are merged (flow.xl has the order), so an `if`
  does not double the work.
- A loop with an `invariant` is not unrolled: the invariant is checked on entry, everything the loop
  writes becomes arbitrary, the invariant is assumed, one iteration runs, and it is checked again;
  `decreases` must fall in that iteration. A call of a function that stands alone is replaced by its
  clauses. When a proof fails this way it is tried again with every loop and call run as it is, and
  only then reported.
- float.xl builds the operators of floats from terms; test/unit/verify_floats.test.xl compares them with
  the CPU's.
- simplify.xl rewrites a condition word by word, blast.xl turns it into gates, sat.xl decides it.

Limits: a proof says nothing about termination of a loop without `decreases` or of a recursive
function; threads do not exist in it (an atomic is a plain access); an allocation never fails, and
one of unknown size is at most 1024 bytes.

## Proofs of xlc

The unit suite `proofs` (docs/harness.md) proves functions of the compiler's own source. A proof stands
directly below what it proves, as a test does.

- It fits a pure function over numbers where a wrong answer gives wrong code and no error: encodings of
  immediates, relocation fields, constant arithmetic, layout, bit tricks, the merge of dataflow states.
- It SHOULD state the meaning, not repeat the code: what the CPU decodes is what was encoded, a constant
  operation gives what the `i64` one gives.
- A `@proof fn` costs an ordinary build nothing. A clause is also a test at run time in the compiler, so
  `requires` and `ensures` MUST NOT stand on a function of a hot loop.
- One proof SHOULD take less than about 5 seconds. A loop over constant divisors, shifts or factors is
  decided where two unknown ones are not.
- A rule buried in a pass is moved into a pure function first: src/util/bits/arith.xl computes constants for
  the optimizer and the interpreter, src/mir/opt/ranges.xl holds the bounds bce.xl works with. The proof covers the
  rule, not the walk over the MIR that applies it.
- Not decided: `popcount64` for every input, and the multipliers of src/mir/opt/divide.xl. Tests cover them.
