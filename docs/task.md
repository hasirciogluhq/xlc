# Task

Open work, in order. The goal and the tracks are in docs/plan.md. Finished work leaves this
file; git history keeps it.

## Track O: MIR optimizations and backend quality

Design and the place of each stage: docs/plan.md, track O. One step per commit or a few; each
step adds the tests that fail without it and keeps the self-host fixpoint.

8. Inliner: an `@inline` attribute it honors. The language has none; it is a language change
   (the xlang repository) before the inliner can read it.
10. Global value numbering of loads inside one expression: gvn (src/mir/opt/gvn.xl) reuses a
    load only when it is a statement of its own (`_t = copy (*p).f`); after copy-prop moves
    loads into the operands of an expression, a repeated load there is computed again.
11. Bounds-check elimination beyond loops: the pass (src/mir/opt/bce.xl) proves an index below
    an array's length or a view's length from the conditions on the way; a range analysis
    (Go's `prove`) would also prove indexes that are sums and indexes into fields.
13. Register allocation for arm32 and i686: the linear scan of arm64 and x86-64
    (src/codegen/common/regalloc.xl) in place of their use-count plans. On x86-64 every register
    local is callee-saved (rbx, r12-r15): the accumulator model leaves no caller-saved register
    free; a model with values in registers would let short ranges take rsi, rdi and r8-r11.
14. Instruction selection, the rest: x86-64 `[base + index * scale]` operands and register
    sources for the left operand (the accumulator model loads it into rax first); arm64 call
    arguments straight into x0-x7 when nothing between clobbers them (they are staged in frame
    slots now); `ccmp` for `&&`/`||` conditions; a frame with no slots and no saves keeps no
    `sub sp`; then a peephole pass over the machine code.
15. Parallel code generation: the bodies are generated on several threads into one object.
    Each thread selects a share of the functions into its own code buffer; one pass then joins
    the buffers, moves the labels and relocations by the offset of each buffer and resolves the
    calls between shares. One object per module does not fit: a body inlined from another
    module may name that module's file-local symbols, and every object pays the selector's
    setup over the whole program (tried: 0.8 s of code generation became 2.9 s).

## Cleanup

Any time, in commits of their own.
- None open.
