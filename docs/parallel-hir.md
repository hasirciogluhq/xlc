# Parallel HIR lowering

HIR lowering is the largest stage that runs on one thread (docs/plan.md, "Status"). This
document holds what stands in its way, measured, and the stages that remove it. Decided with the
user on 2026-12-21: the semantic data model is rewritten in stages; each stage lands on its own,
keeps the output bytes of every `-j`, and keeps the self-host fixpoint.

## Measured

The self-build at `-O0 -j 1` on Linux x86-64 (2026-12-21, callgrind and `--time-passes`):

- HIR lowering takes 1.4 s: 1.2 s the bodies of the modules (lower/items.xl `lowerBatch`),
  0.25 s the generic instances. It is 27% of the instructions of the build.
- The bodies create 543,000 type records (sema/types.xl): 573,000 calls of `Types.adopt`
  (a deep copy of a type of another module, or of the same one), 101,000 pointer types, 90,000
  aggregate types, 79,000 copies of AST types. `Sema.classOwners`, a cache per type index,
  grows with them (488,000 entries).
- The bodies add few other records: 331 instance items, 691 declarations, 1,157 parameters,
  1,212 synthesized expressions, 673 constants.

## What blocks threads

- Types are records, not values. A record carries its source span; resolution rewrites a
  `Named` record in place; a child is an inline copy of a record. Equal types have different
  indices, so a type cannot be looked up, only made again.
- Every table of a `Sema` is a `Vec`. A thread that appends may move it while another reads a
  pointer into it (`declOf`, `Types.at`).
- An instance can belong to another module's `Sema`; instances, their items and the pending
  lists are numbered in the order they are made.
- The HIR builder (lower/builder.xl) is one set of arrays for the whole program: expressions,
  statements, strings, the `called` set, the lent events, the drop glues made once.
- Diagnostics are reported in the order the bodies are lowered.

## Stages

1. Done (d73e689): the state of the operation a thread runs on a module (the generic body it
   lowers, constant evaluation, cycle guards) is in `SemaCtx`, one per thread and module
   (`Sema.cx`, util/alloc.xl `threadSlot`).
2. Fewer type records. Done in part: a type resolved outside a generic body is kept per index
   (35cc49a), `adopt` copies a settled type once per source (55668c2), an AST type the lowering
   reads is copied once (bfb0a27). The bodies now make 228,000 records, not 543,000, and HIR
   lowering runs 15% fewer instructions. Left: primitive types made once per module.
3. Shared state that threads may touch:
   - Done: the type arena (sema/types.xl) is three `StableVec`s (util/collections/stable.xl):
     records, string views and bytes keep their address, a push takes a spin lock, and the
     inline children of a record are claimed as one block, so a range stays contiguous.
     `intern` takes a lock of its own.
   - The caches the bodies fill (`Sema.resolved`, `Types.adopted`, `Types.astTypes`,
     `classOwners`, layouts, constants) per thread, in `SemaCtx`: their results are types of
     the thread's own making, so no thread waits on another.
   - Done: the tables of a `Sema` that bodies append to (items, declarations, parameters,
     fields, variants, enum members, symbols, constants, layouts, the synthesized AST) are
     `StableVec`s too, so a record a thread holds keeps its address while another thread
     instantiates. The chunk table has 64 x 128 entries, so a small list costs about 1.5 KB.
   - Done: util/phaselock.xl, and every write the bodies make to state other threads read is
     inside its exclusive part: instances, method instances, pack instances, closures, impl
     copies, the impl index, enum values, `define` values, layouts by name, derived aliases,
     the array-length scopes, the compile-time interpreter, `Peers.byKey` and every diagnostic
     (`Sema.error`, the engine's builders). A cache is read first without the lock and looked
     up again inside it. The constants, layouts and synthesized expressions are appended
     without it (a stable list takes its own lock, and the index comes from `push`). The quiet
     depth of the diagnostic engine is per thread. Outside a phase the lock does nothing.
   - The other tables (instances, method instances, impl copies, the caches by name) grow only
     at instantiation. A thread lowers a body holding a shared lock
     on the program and releases it only while it instantiates, which takes the lock
     exclusively. So a table moves only where it already moves on one thread: inside the
     thread's own call to `instantiate`. The compile-time interpreter runs under the exclusive
     lock too.
   - `scopeEpoch` (lower/state.xl) moves into the scope stack of each `Lowerer`.
4. Done: deterministic order (sema/phase.xl). `phaseMark` records the length of each list a
   phase appends to (instance names, pending instances, aggregate order, pending methods);
   after the phase, `phaseSettle` puts what was appended in name order. Instance numbers stay
   as made; `Sema.instanceOrder` maps a position in the settled order to an instance, and the
   lists iterated by position (lower/impls.xl `lowerGenericImpls`) go through
   `Sema.instanceAt`. The order of the phase's appends no longer depends on time.
5. Done: bodies on threads. A job is one module's `lowerBatch` and `lowerImpls`, with the
   module's own `Lowerer` (session/program.xl `lowerModule`). The self-build has 455 modules;
   the largest takes 45 ms, so modules spread well over a few threads. Each job lowers into a
   fragment of the builder (`HirBuilder.fragment`, fbb347e); the fragments are joined in job
   order (indices moved by each fragment's offsets, a drop glue kept once, a second impl of a
   type and interface reported E0731). A job yields its shared hold between items and before
   each statement (`jobYield`), so a writer waits for a statement, not a module. A wait spins
   64 times, then gives the CPU away, so more threads than CPUs do not stall. With `-j 1` the
   jobs run in order on the calling thread. The generic instances left pending after the
   phase are lowered on one thread.

Measured after stage 5 (self-build, `-O0`, Linux x86-64, 4 CPUs): the bodies take 530 ms on 4
threads (1.1 s on one), HIR lowering in all 1.1 s (1.65 s). The output of 15 builds at `-j 1`,
`-j 4` and `-j 8` was the same bytes, and the same at `-O2`. The arenas of the fragments are
copied on threads too (`HirBuilder.joinArenas`: the offsets are summed first, then each fragment
writes its own range); the rest of the join runs in fragment order.

6. Done: the pending work in rounds (session/program.xl). Before a round each module's pending
   instance items and method instances are taken from its `Sema` (lower/instances.xl
   `takePending`); a round is a phase like stage 5 whose job lowers its batch, the lazy methods
   and functions called so far (`HirBuilder.isCalled` reads the fragment and its base) and the
   generic impls of the instances made before the round (`instanceEnd`). What a round requests
   waits for the next; rounds run until one lowers nothing. A batch over 16 entries is split in
   contiguous parts over helper lowerers of the module (at most 7, constants, so the split does
   not depend on `-j`): a helper keeps the lazy methods of the classes it lowered, and its
   closures are numbered from `k << 20`. The self-build takes 12 rounds; the first holds most of
   the work (std's `Vec` module alone requests 269 instances).

Measured after stage 6 and the allocator's chunks (docs/util.md): HIR lowering of the self-build
takes 720 ms on 4 threads (1.05 s before stage 6 with the same allocator, 1.6 s on one thread).
16 builds at `-j 1`, `-j 2`, `-j 4` and `-j 8` gave the same bytes, and the same at `-O2`.

The rule that makes the output the same for every `-j`: during the phase, a job reads only the
state from before the phase and its own writes. So the set of drop glues made so far, the
`called` set and the diagnostics already reported are per job, and joined after the phase in job
order (the first job's glue of a name is kept). Writes every job may make (an instance) are the
same whoever makes them first, and what is ordered by them (the pending instances) is ordered by
job after the phase. The caches of stage 3 hold results that do not depend on which job asked.

The join moves these indices of a fragment by the sizes of the arenas before it: in an
expression `lhs`, `rhs` (expressions), `argFirst` (`refs`), `fieldFirst` (field inits),
`operandFirst` (asm operands), `clobberFirst` (strings); in a statement `target`, `value`
(expressions) and the body, else and step ranges (statements); a `refs` entry, a field init's
and an operand's `value` (expressions); a function's body and unwind ranges (statements); the
call log and the lent events (expressions).
