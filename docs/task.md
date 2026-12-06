# Task

Open work, in order. The goal and the tracks are in docs/plan.md. Finished work leaves this
file; git history keeps it.

## Track O: MIR optimizations and backend quality

Design and the place of each stage: docs/plan.md, track O. One step per commit or a few; each
step adds the tests that fail without it and keeps the self-host fixpoint.

1. Measure. test/bench: a few xlang programs with a Rust twin each (integer loops, `Vec` and
   `String` work, struct-heavy code, a hash map, recursion). `harness bench` builds both
   (`rustc -O`), runs them and prints compile and run times. `--time-passes` in xlc prints the
   time of each stage (parse, sema, HIR, MIR, analysis, opt, codegen, link).
2. Analysis cost. src/analysis/moves.xl keeps a full row of every local per block: track only
   the locals that can be moved (not Copy), and copy rows in bulk. It takes 47% of a std build.
3. Pass manager. src/mir/opt: an ordered pass list, `-O0`/`-O1`/`-O2`, a MIR validator run after
   every pass in the tests, `--dump-mir=PASS`, per-pass timing. MIR-in/MIR-out unit tests.
4. Cleanups (run at `-O0` too): simplify CFG (unreachable blocks, straight-line merges, a branch
   on a constant becomes a goto), remove dead locals and renumber. Move the "folded temporary"
   logic of src/codegen/common/mirinfo.xl here, so every selector gets it.
5. Constant propagation and folding, and instruction simplification (`x + 0`, `x * 1`, shifts
   for powers of two, comparisons of known values).
6. Copy propagation and dead store elimination: a temporary assigned once and read once is
   replaced by its value; a store nothing reads goes.
7. Scalar replacement of aggregates: a struct or tuple local whose address is not taken becomes
   one local per field, so it lives in registers and is not copied with memcpy.
8. Inliner: bottom-up over the call graph; inline `@inline`, small bodies (a cost limit) and
   functions with one call site; then steps 4 to 7 again. Units store the optimized MIR of the
   inline candidates (docs/units.md), so std's `Vec.get` inlines into the importer.
9. Collector: reachability over the optimized MIR from the roots replaces the HIR prune
   (src/hir/prune.xl, src/cli/program.xl); items only mentioned in removed code are still
   checked.
10. Global value numbering: equal expressions and loads with no store in between are computed
    once.
11. Bounds-check elimination: a range analysis (Go's `prove`) removes the checks of `--safety`
    modes whose index is known to be in range, loop induction variables first.
12. Loop passes: loop-invariant code motion and strength reduction of induction variables.
13. Register allocation: liveness and linear scan for arm64 and x86-64 (then arm32 and i686) in
    place of the use-count plan; values stay in registers across blocks, copies are coalesced,
    caller-saved registers are used with spills around calls.
14. Instruction selection: addressing modes (base + scaled index), `madd`/`msub`, `csel`/`cmov`,
    compare-and-branch fusion, wider immediates; then a peephole pass over the machine code.
15. Parallel code generation: the bodies of different modules are generated on several threads.

## Cleanup

Any time, in commits of their own.
- None open.
