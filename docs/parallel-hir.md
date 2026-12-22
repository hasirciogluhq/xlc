# Parallel HIR lowering

How the bodies of a program are lowered to HIR on `-j` threads with the same output bytes for
every thread count. The stage numbers are the ones the source comments name.

## The rule

During a phase, a job reads only the state from before the phase and its own writes. So the set of
drop glues made so far, the `called` set and the diagnostics already reported are per job, and
joined after the phase in job order (the first job's glue of a name is kept). Writes every job may
make (an instance) are the same whoever makes them first, and what is ordered by them (the pending
instances) is put in order after the phase. A cache holds only results that do not depend on
which job asked.

## Stages

1. Per-thread state. What a thread is doing on a module (the generic body it lowers, constant
   evaluation, cycle guards) is in `SemaCtx`, one per thread and module (`Sema.cx`, util/alloc.xl
   `threadSlot`).
2. Few type records. A type resolved outside a generic body is kept per index, `Types.adopt`
   copies a settled type once per source, and an AST type the lowering reads is copied into the
   arena once.
3. Shared state that threads may touch:
   - The type arena (sema/types.xl) and the tables of a `Sema` that bodies append to (items,
     declarations, parameters, fields, variants, enum members, symbols, instances, method and pack
     instances, constants, layouts, the synthesized AST) are `StableVec`s (util/collections/stable.xl): a record keeps its address
     while another thread appends, and a push takes a spin lock. The inline children of a type
     record are claimed as one block, so a range stays contiguous.
   - The caches the bodies fill (resolved types, class owners, adopted types, AST type copies) are
     per thread: their results are types of the thread's own making, so no thread waits on
     another.
   - An instance, a method instance and a pack instance are made between `createEnter` and
     `createLeave` of util/phaselock.xl: the threads that make one take turns, the other jobs run
     on. The name of the instance goes into the name index as the last step, after the parts of a
     payload enum, so a thread that finds it finds all of it. The index and the interned texts
     (util/sym.xl) are `TextTable`s (util/collections/texttable.xl), which are read without a
     lock. No diagnostic is reported and no constant evaluated in between: both need the
     exclusive part.
   - What a phase would build on first use is built before it: the module keys, the impl index
     and the marks of the array lengths.
   - The other tables (closures, impl copies, the impl index once a copy is added, enum and `define` values, layouts by name, derived aliases, the array-length
     scopes), the compile-time interpreter and every diagnostic are written inside the exclusive
     part of util/phaselock.xl. A thread lowers a body holding a shared lock on the program. A
     cache is read first without the exclusive lock and looked up again inside it. Outside a
     phase the lock does nothing.
4. Settled order (sema/phase.xl). `phaseMark` records the length of each list a phase appends to
   (instance names, pending instances, aggregate order, pending methods); after the phase,
   `phaseSettle` puts what was appended in name order. Instance numbers stay as made;
   `Sema.instanceOrder` maps a position in the settled order to an instance, and the lists
   iterated by position (lower/impls.xl `lowerGenericImpls`) go through `Sema.instanceAt`.
5. Bodies on threads. A job is one module's `lowerBatch` and `lowerImpls`, with the module's own
   `Lowerer` (session/program.xl `lowerModule`). Each job lowers into a fragment of the builder
   (`HirBuilder.fragment`); the fragments are joined in job order (a drop glue kept once, a second
   impl of a type and interface reported E0731). The arenas are copied on threads
   (`HirBuilder.joinArenas`: the offsets are summed first, then each fragment writes its own
   range). A job yields its shared hold between items and before each statement (`jobYield`), so a
   writer waits for a statement, not a module. A wait spins 64 times, then gives the CPU away.
   With `-j 1` the jobs run in order on the calling thread.
6. The pending work in rounds (session/program.xl). Before a round each module's pending instance
   items and method instances are taken from its `Sema` (lower/instances.xl `takePending`); a
   round is a phase like stage 5 whose job lowers its batch, the lazy methods and functions called
   so far (`HirBuilder.isCalled` reads the fragment and its base) and the generic impls of the
   instances made before the round (`instanceEnd`). What a round requests waits for the next;
   rounds run until one lowers nothing. A batch over 16 entries is split in contiguous parts over
   helper lowerers of the module (at most 7, constants, so the split does not depend on `-j`): a
   helper keeps the lazy methods of the classes it lowered, and its closures are numbered from
   `k << 20`.

HIR lowering of the self-build takes 720 ms on 4 threads and 1.6 s on one (Linux x86-64,
2026-12-21).

## The join

The join moves these indices of a fragment by the sizes of the arenas before it: in an
expression `lhs`, `rhs` (expressions), `argFirst` (`refs`), `fieldFirst` (field inits),
`operandFirst` (asm operands), `clobberFirst` (strings); in a statement `target`, `value`
(expressions) and the body, else and step ranges (statements); a `refs` entry, a field init's
and an operand's `value` (expressions); a function's body and unwind ranges (statements); the
call log and the lent events (expressions).

## Primitive types

- A primitive type is a new record at each use: a record holds the span of its use, so uses cannot
  share one. Its spelling is a constant text (sema/types.xl `basicText`) and allocates nothing.
