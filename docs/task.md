# Task

Open work, in order. The goal and the tracks are in docs/plan.md. Finished work leaves this
file; git history keeps it.

## Track O: MIR optimizations and backend quality

Design and the place of each stage: docs/plan.md, track O. One step per commit or a few; each
step adds the tests that fail without it and keeps the self-host fixpoint.

5. Constant propagation and folding, and instruction simplification (`x + 0`, `x * 1`, shifts
   for powers of two, comparisons of known values).
6. Copy propagation and dead store elimination: a temporary assigned once and read once is
   replaced by its value; a store nothing reads goes.
8. Inliner: an `@inline` attribute it honors. The language has none; it is a language change
   (the xlang repository) before the inliner can read it.
10. Global value numbering: equal expressions and loads with no store in between are computed
    once.
11. Bounds-check elimination beyond loops: the pass (src/mir/opt/bce.xl) proves an index below
    an array's length or a view's length from the conditions on the way; a range analysis
    (Go's `prove`) would also prove indexes that are sums and indexes into fields.
13. Register allocation: liveness and linear scan for arm64 and x86-64 (then arm32 and i686) in
    place of the use-count plan; values stay in registers across blocks, copies are coalesced,
    caller-saved registers are used with spills around calls.
14. Instruction selection: addressing modes (base + scaled index), `madd`/`msub`, `csel`/`cmov`,
    compare-and-branch fusion, wider immediates; then a peephole pass over the machine code.
15. Parallel code generation: the bodies are generated on several threads into one object.
    Each thread selects a share of the functions into its own code buffer; one pass then joins
    the buffers, moves the labels and relocations by the offset of each buffer and resolves the
    calls between shares. One object per module does not fit: a body inlined from another
    module may name that module's file-local symbols, and every object pays the selector's
    setup over the whole program (tried: 0.8 s of code generation became 2.9 s).

## Cleanup

Any time, in commits of their own.
- None open.
