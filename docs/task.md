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
16. Compile speed, use counts: copy-prop, const-prop, facts, sroa and dead-stores each count
    the uses of the whole body again (`cfg::countUses`, about 6 % of the self-build). Count
    once per round and keep the counts right as a pass edits, or count only the locals a pass
    asks about.
17. Compile speed, allocation (about 5 % in `Heap.alloc` and `free`): Vecs the passes grow one
    push at a time, `Terminator.init` and `Rvalue.init` per statement, and `Operand`, which
    carries both a `Place` and a `Constant`; an operand that holds only the one it is.
18. Compile speed, linear lookups of the lowering and sema: `ScopeStack.lookup`, `findField`,
    `methodsNamed`, `lookupEntity`, `Sema.genericParamsOf`, `hir/prune::lookupName`. Each
    becomes an index, as `implsWith` did for the impls.
19. Compile speed, hashing (about 7 %: `siphash13`, `rapidhash`, `StrIndex.slotOf`): the
    compiler's `HashMap<String, ...>` maps move to the src/util tables (swiss, idmap, textmap)
    once they land, with a fixed seed so the output stays the same on every run.
20. Struct methods: done. `&s` of a struct or class that implements `I` converts to `*I`: the
    compiler holds an interface value in a hidden temporary of the enclosing block and passes its
    address (src/lower/diagnose.xl `toInterfacePointer`), so `format("{}", &s)` finds
    `formatArg(f, v: *Display)`. The rules: only a pointer to a struct or class converts (a
    struct value does not, E0708); no impl is E0504; returning the converted pointer is E0760; a
    global initializer is E0709; `p as *I` is the same conversion, never a reinterpretation; an
    exact `*String` overload still beats `*Display`. Left: Sym (src/util/sym.xl) may drop its
    workaround once the pinned release has this. (Overloaded methods of an inherent `impl` on a
    struct, a class and a generic type are done: src/lower/inherent.xl; a wrong argument count
    to a single generic method is E0710 there, as for a plain method. `P.make(2)` is not a form: the language has no static methods, so it
    stays E0706.)

## Cleanup

Any time, in commits of their own.
- None open.
