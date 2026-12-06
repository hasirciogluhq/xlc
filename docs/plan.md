# Plan

The goal of xlc and the features still to add. The open work, in order, is in docs/task.md.

## Goal

Reached on 2026-12-02:
- First gate: the self-built xlc compiles `hello.xl` with `--import std` and runs it.
- Second gate: the self-built xlc builds the `xl` tool (xlang repo, `src/main.xl`, std v1.6.2).
- Self-host: xlc built by xlc builds itself to the same bytes (`harness selfhost`, docs/harness.md).

Reached on 2026-12-05: no form the docs describe is known to be lowered wrong, and every check
of the diagnostic table is made.

Now: track O (MIR optimizations and backend quality), then the backend gaps
(docs/codegen.md) and the open parts of the other tracks (docs/task.md).

## Tracks

User request 2026-11-17. Split of duties: xlc only translates what it is given (files in, files
out, no cache directory of its own, no network); everything about where files live, when to
rebuild and what to fetch is `xl`.

L. Own linker (no `cc`, `ld.lld`, `lld-link`, `llvm-dlltool`, `llvm-ar` left).
   - xlc already writes the objects; the link is one more output of the same translation
     (`--emit=exe|shared|static`), so it belongs in xlc: src/link/ next to src/codegen/.
   - Order, simplest first: static archive (`ar` format, the Windows `.lib` variant); ELF static
     executable (Linux arm64/armv7, no dynamic loader); Mach-O executable (dyld load commands,
     chained fixups, `LC_MAIN`, and the ad-hoc code signature arm64 macOS requires before it
     runs a binary); PE/COFF executable with import tables written directly (replaces
     `llvm-dlltool` and import libraries); then shared libraries (ELF `.so`, `.dylib`, `.dll`).
   - Input: our own objects plus prebuilt objects/archives handed on the command line, so the
     reader parses the standard formats, not only what xlc writes.
   - Tests: e2e rows link and run per OS; the system-tool paths of the linker driver
     (src/driver/link.xl) are deleted at the end.
   - Status 2026-12-05: done. Archives, ELF, Mach-O and PE programs and shared libraries, with
     `@library` imports and `--crt` (a dynamic ELF program with the host's C library, libc++
     and `__unwind_info` on macOS, the static MSVC CRT on Windows), are linked by src/link/
     (docs/linker.md); no system tool runs. Decided 2026-12-05: the CLI keeps its options;
     `--link-arg` takes `-L`, `-l`, `-Wl,-rpath,`, `/libpath:` and input files and refuses the
     rest. src/driver/link.xl stays as the thin driver that finds the libraries and feeds the
     linkers.

U. Compiled packages ("units"; the name is open), incremental builds and the cache.
   - A unit is one package compiled once per (compiler version, target, defines, features,
     safety mode, dependency unit hashes). The stdlib is a unit like any other: today every
     build parses and checks all of std again; as a unit it is built once per target and
     reused.
   - One unit file (`.xlu`, a small container with a table of sections), written by
     `xlc --emit=unit` and read with `--unit name=path`:
     - interface: the exported names, types, layouts, enum values, constants, roles,
       `@init` order, so importers type-check without the source;
     - templates: the checked AST and the sema declarations of everything an importer must
       instantiate: generic functions, classes, methods and impls, and macros. A generic is
       lowered only per instance, from its AST with the type parameters bound, so neither HIR
       nor MIR exists for it before the importer's types are known (decided 2026-12-04; the
       plan first said HIR, written before MIR existed);
     - MIR of the bodies an importer runs or inlines: `@inline` functions and the compile-time
       functions of track C. The producer already ran the flow analyses on it, so the importer
       does not check it again, and the interpreter of track C runs MIR (explicit blocks, no
       nested expressions) rather than HIR;
     - native code: one object section for the target with every non-generic function (no MIR
       or HIR for them: the importer only links them);
     - fingerprints: a hash per item (signature hash and body hash), so a change in a body
       only rebuilds importers when the signature hash changed.
   - Why mixed and not only objects: generic and compile-time code has no machine code until
     the importer's types are known; plain code does, and storing it as an object means the
     importer never compiles it again. Instances made in two units can both exist: the final
     link keeps one by symbol name (COMDAT/weak-style, needs track L).
   - The final step: xlc reads the units, instantiates generics, runs the codegen for the root
     package and links the objects of all units (track L).
   - `xl` side (not in xlc): computes the unit key, keeps the units in its cache
     (`.xlang/cache/units/<key>.xlu`), decides what is stale, builds the dependency order in
     parallel, and passes `--unit` flags; `xl clean` and the uninstall scripts know the
     directory. xlc never looks for a unit by itself.
   - Incremental inside one unit (later): the per-item fingerprints let xlc reuse the native
     code of unchanged functions from the previous unit file handed to it (`--previous`).
   - Status 2026-12-05: the xlc side is done (docs/units.md); the AST section is stored by
     column, so the std unit is 8.3 MB.
     Decided 2026-12-05: no interface section of its own. The stored AST is the interface, as
     it is the template (a second encoding of sema's declarations would have to follow every
     change of sema). Fingerprints per item are per-module signature hashes: a change to a
     plain body does not regenerate the importers' objects. The `xl` side (unit keys, the cache
     directory, `--unit` and `--previous` flags) is not started; it is work in the xlang
     repository.

C. Compile-time functions and attributes (libraries extend the language without the compiler
   knowing them).
   - A library declares `@attribute fn name(decl: str, args...) -> str`. A user writes
     `@name(args)` on a struct, class, enum or function; the compiler calls the function at
     compile time and adds the items it returns (methods, impls, functions) to the module, then
     checks them like hand-written code. Typical: equality, hashing, formatting,
     serialization, builders, registration tables.
   - Plain values cross, so the compiler knows no library type and std needs no `Decl`:
     `decl` is a text that sema builds, one line per fact (`struct P`, `generic T`,
     `field x i32`, `member Red`, `value i32`, `method get`, `param x i32`, `returns i32`;
     types as written). An argument is an integer, a string or an identifier (`true`/`false`
     for a `bool`). The result is xlang source; src/session/compilation.xl appends it to the
     module's text and parses the module again, so an error in it points into the added text.
     One round: an attribute on a generated item is not expanded. E0784: a bad definition or
     use. The format is in src/interp/attribute.xl.
   - Execution: an interpreter over MIR inside xlc, not a native plugin (planned as HIR before
     MIR existed; see track U). Portable (the unit
     carries MIR, so it runs on any host for any target), deterministic, and sandboxed: no
     files, network, processes or clock; the only inputs are the declaration and the args.
     A compile-time function may call only other compile-time-able code (no syscall, no
     `declare fn`), checked with a diagnostic.
   - Stored in the unit as MIR (track U); evaluated after the imports are linked, before
     analysis. A unit stores the expanded module, so an importer does not expand it again.
     Results are cached in the importer's unit by (function body hash, input declaration
     hash).
   - Needs: the MIR interpreter (also gives `const` evaluation of calls), and track U for
     sharing across packages.
   - Status 2026-12-05: done (src/interp). A call in a `const`, a global initializer or an
     array length runs in the MIR interpreter, and so does an `@attribute` function. E0782
     refuses what the sandbox forbids, E0783 reports a panic, a fault or a limit. A struct,
     array or tuple result becomes a literal; a class result stays E0715. std `String`, `Vec`
     and `Box` run at compile time (xl-std v1.6.5); a `HashMap` stays refused, as it draws its
     hash key from OS entropy. Units store the MIR and the results (docs/units.md).

O. MIR optimizations and backend quality (user request 2026-12-06).
   - Goal: programs xlc builds run faster than the same programs built by rustc -O, and xlc
     compiles faster than rustc. The compile time is ours to win; the run time is won by the
     passes below. xlc itself is built by xlc, so every pass also speeds up the compiler.
   - Measured 2026-12-06 (M3, stage 1 of rc.13 builds src/main.xl): 81k lines of compiler and
     39k of std in 5.7 s user time, 73 G instructions, 1.66 GiB peak. CI: 11 s on linux-amd64,
     14 s on darwin-arm64, 18 s on darwin-amd64. `--time-passes`: opt 47 %, hir 21 %, load
     12 %, codegen and link 13 %, mir 5 %. A sampling profile puts about 29 % of the samples in
     allocation (`Heap.alloc`, `free`, `Vec.reserve`, `String.append`, drop glue, clones of
     MIR values), about 7 % in hashing (`siphash13`, `rapidhash`, `StrIndex.slotOf`), about 7 %
     in the use counts the MIR passes rebuild (`cfg::countUses`, `Uses.*`), and about 4 % in
     linear lookups of the lowering (`searchImpls`, `methodsNamed`, `findField`); licm alone
     takes 0.33 s. The MIR holds type names, names and operators as `String`s, so every copy of
     a statement allocates and every type query hashes a string.
   - Done: the inliner moves the body of a callee called once instead of copying it, and the
     second round skips that body (3 % fewer instructions in the self-build).
   - Done: the MIR type spellings, names, operators, glue, return types and constant texts are
     interned `Sym`s (src/util/sym.xl), so a copy of a statement no longer allocates for them
     (3 % fewer instructions, 7 % less peak memory in the self-build).
   - Done: licm counts the uses and finds the read sites once per body, not once per loop;
     strength reduction counts them at the first product; `Terminator.successors` reads the
     targets in place instead of copying them (10 % fewer instructions, same output).
   - Done: the method lookup of the lowering finds the impls with a method of the name through
     an index per module (`implsWith`) instead of scanning every item of every module (3 %).
     Self-build now: 59.5 G instructions, 1.99 GiB peak. The next compile-speed steps are
     docs/task.md items 16 to 19.
   - Where things go, as rustc, Swift and Go do it:
     1. AST, sema, HIR, MIR build: every body of the packages compiled from source. A library
        that comes as a unit is not compiled again (track U, as a Rust rlib).
     2. Mandatory analyses on the unoptimized MIR (src/analysis: moves, escapes, assigned, nil,
        deletes, leaks). Diagnostics never depend on optimization or on use: an unused function
        is checked like a used one. `assigned`, `nil`, `deletes` and `leaks` run on the forward
        dataflow solver in flow.xl: one small state per tracked local at every block entry, a
        FIFO worklist from block 0, a join of the states of two edges, which a merge of two equal
        rows skips; `solveEdges` also refines the state on each outgoing edge of a branch.
        `moves` and `escapes` keep their own rows, whose state is more than one byte per local
        (`moves` refines it per edge by the flags, `escapes` keeps a field mask and a pointer
        target per local); `moves` drives the same worklist (flow.xl `blockWorklist`, a src/util
        `Worklist`). The analyses only read the MIR; the session runs them once, before
        `optimize`, and only on a program without errors.
        - Function summaries, `summary.xl`: before the passes, every body of the module gets a
          summary of what it does with each parameter: deleted on every path that returns or on
          some path, may be deleted, may be kept (stored into a global, returned, stored
          elsewhere), stored into a global or returned on some path, and whether the function may
          write through a pointer. The direct-call graph is solved callees first by its strongly
          connected components (src/util `scc`); a cycle is iterated on a worklist to a fixed
          point. A function with no body in the module, and an indirect, virtual or interface
          call, has the unknown summary, which claims nothing. `deletes` uses the summaries so a
          call that deletes its argument is a delete site (E0786, E0787, E0788, W0773, W0774
          across a call); `escapes` reports a frame address passed to a function that stores it
          into a global, marks the result of a call that may return a marked argument, and keeps
          its pointer targets across a call that writes no memory. `leaks` uses them so a
          call that neither keeps nor may delete its argument leaves the object owned by the
          local.
        - W0772, `assigned.xl`: `local x: T` without a value gives the MIR a zeroing store marked
          `Statement.declares`. The state of the local is assigned, unassigned, or unassigned on
          some paths; the declaration makes it unassigned again on every iteration of a loop that
          holds it. A store into the whole local (an assignment, the result of a call) assigns
          it. A use of a local that is not assigned is a warning: a read of it or of a part (a
          move, a condition, a return), its address or a slice (`&x`, `x[a..b]`), or a store into
          a part (`x.f = v`, `x[i] = v`). A call that fills the local through `&x` is not an
          assignment: what is done through an address is not followed. A drop is not a use. A
          place that goes through a pointer or an index of a pointer, slice or `str` only reads
          the local. Only a user local is tracked, not a compiler temporary. One finding is
          reported per local, at its first use in source order, with the declaration as the second
          label. The fix is a value at the declaration (`T { }` or `[0; N]` when zero is meant),
          or an assignment of the whole local on every path before the use.
     3. The optimization pipeline (src/mir/opt): per body, then the inliner over the call graph,
        then the per-body passes again. Runs only on a program without errors.
     4. The collector: reachability from the roots (entry, exports, `@init`, address-taken
        functions, vtables) over the optimized MIR, so an inlined or folded call leaves nothing
        behind (src/hir/prune.xl `collectReachable`, src/cli/program.xl). The HIR prune with the
        same roots runs before the pipeline as the cheap first cut, so only what the HIR reaches
        is optimized. An item only mentioned in code the optimizer removed is still checked
        (rustc's "mentioned items").
     5. Code generation of the reachable bodies; the unit objects are linked; the linker drops
        what no relocation reaches.
   - Units store the optimized MIR of small functions (`inline:KEY`, docs/units.md), so the
     inliner works across packages; generic templates stay AST (track U), and the importer
     inlines the instances it makes itself. The language has no `@inline` attribute yet.
   - Every pass keeps the MIR valid: a validator runs after each pass in the tests. Every pass
     has a unit test whose program changes behavior or MIR without it, and a `--dump-mir=PASS`
     view. `-O0` runs only the cheap cleanups that speed up code generation.
   - Benchmarks: bench/ holds xlang programs with a Rust twin (docs/bench.md); the harness builds both,
     runs them and reports compile and run times. A pass lands only when the benchmarks do not
     get slower.

## Codegen

Done: arm64 (macOS, Linux, the generic OS, Windows; Windows arm64 runs on the windows-11-arm CI
runner), arm32 (armv7 Linux and the generic OS, A32 and T32 for thumbv7, GOT accesses, a
register allocator for integers and floats), x86-64 and i686 (Linux, the generic OS, Windows;
x86-64 also macOS). Every selector reads function bodies from MIR. Gaps: docs/task.md
"Codegen" and docs/codegen.md.
