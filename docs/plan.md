# Plan

The goal of xlc and the features still to add. The open work, in order, is in docs/task.md.

## Goal

Reached on 2026-12-02:
- First gate: the self-built xlc compiles `hello.xl` with `--import std` and runs it.
- Second gate: the self-built xlc builds the `xl` tool (xlang repo, `src/main.xl`, std v1.6.2).
- Self-host: xlc built by xlc builds itself to the same bytes (test/selfhost/run.sh).

Now: the language as xlang-docs describes it, in this order:
1. No wrong code: every form the docs describe is lowered as they say, or refused with a
   diagnostic (docs/task.md, "Open bugs").
2. Every check of the diagnostic table (src/util/diagnostics.xl) is made (docs/task.md,
   "Missing checks").
3. The backend gaps (src/codegen/codegen.md).
Then the tracks below.

## Later tracks

Later tracks (user request 2026-11-17; design, not started). Split of duties: xlc only
translates what it is given (files in, files out, no cache directory of its own, no network);
everything about where files live, when to rebuild and what to fetch is `xl`.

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
   - Tests: e2e rows link and run per OS; the linker driver (src/driver/link.xl) is deleted
     at the end.
   - Status 2026-12-05 (docs/linker.md): `--emit=static` writes the GNU, BSD and COFF archives
     itself; a static ELF program (x86-64, i386, aarch64, arm) is linked by src/link/elf.xl
     with the `@library` archives, and so is an ELF shared library, which also imports from the
     `@library` shared objects (`ld.lld` only for `--crt`, other `--link-arg` options and an
     i386 library that imports); `--link-arg -LDIR` and `-Wl,-rpath,DIR` are the own linkers'
     (decided 2026-12-05: the CLI keeps its options, the linkers take the two common ones); a
     macOS program (arm64, x86-64) is linked by src/link/macho.xl with libSystem, chained fixups and the ad-hoc
     signature, and so is a macOS dylib; both load the dylib of each `@library` library (`cc`
     only for `--crt` and `--link-arg` options other than `-L` and `-Wl,-rpath,`).
     A Windows program or DLL (x86-64, i686, arm64) is linked by src/link/pe.xl with its import
     tables written directly; it reads static and import libraries and writes a DLL's own
     (`lld-link` only for `--crt` and `--link-arg`). Open: the remaining fallbacks to the
     system tools (`--crt`, the other `--link-arg` options, i386 shared-library imports).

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
   - Status 2026-12-04: phase 1 is in xlc (docs/units.md): `--emit=unit`, `--unit`, the
     container with the sources and one object per module; the importer skips MIR, analysis
     and code generation of the unit's modules. Phase 2: an instance object with its symbol
     list; the importer lowers no body of the unit's functions. Phase 3: the parsed AST of
     each module (`ast:PATH`); the importer parses nothing of a unit. Phase 4: a fingerprint
     per module (`fp:PATH`) and `--previous`, which copies the objects of unchanged modules
     from the last unit. Decided 2026-12-05: no interface section of its own. The stored AST is
     the interface, as it is the template (a second encoding of sema's declarations would have
     to follow every change of sema); the importer collects the declarations from it and skips
     the checks of the unit's modules. Fingerprints per item are the signature hashes of
     docs/units.md: a change to a plain body does not regenerate the importers' objects. The
     MIR of the module's functions (`mir:KEY`) is what the importer's compile-time calls run.
     Open: a smaller AST section.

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
   - Status 2026-12-04: phase 1 is in xlc (src/interp): a call in a `const`, a global
     initializer or an array length runs in a MIR interpreter (a sandbox: E0782 refuses what
     it forbids, E0783 reports a panic, a fault or a limit). Functions are lowered on demand
     from the AST into a compile-time HIR builder. Phase 2: a call takes the block `const`s
     it names as arguments; impl methods and methods of generic class instances; a struct,
     array or tuple result becomes a literal (a class result stays E0715, a pointer, payload
     enum or union inside is E0782); attributes as above; an array length reads module
     `const`s and the block `const`s before it (`[u8; A]`, `[u8; f(A)]`, per instance in a
     generic body; a `local` of the same name hides one). std `String`, `Vec` and `Box` run
     at compile time from xl-std v1.6.5: they allocate through the registered `alloc`/`free`,
     which the interpreter serves from its own memory, and the program forwards to
     `currentAllocator` (test/unit/ct_std.test.xl). A `HashMap` stays refused: it draws its
     hash key from OS entropy. A function a unit stores MIR for runs from that MIR (a body that
     names a generic instance is lowered from the AST, docs/units.md). A unit build keeps the
     results of its calls in the section `ct` and takes them back with `--previous` while the
     modules each depends on are unchanged (docs/units.md "Compile-time results").

Order of the tracks: U interface + template sections and the stdlib as a unit first (largest
build time gain), then L (needed for the native-code sections and instance dedupe across units),
then C (needs the interpreter and the unit MIR).

## Codegen

Done: arm64 (macOS, Linux, the generic OS, Windows; Windows arm64 runs on the windows-11-arm CI
runner), arm32 (armv7 Linux and the generic OS, A32 and T32 for thumbv7, GOT accesses, a
register allocator for 4-byte integers), x86-64 and i686 (Linux, the generic OS, Windows;
x86-64 also macOS). Every selector reads function bodies from MIR. Gaps: docs/task.md
"Codegen" and src/codegen/codegen.md.

## Rules

- Port by improving the old C++, never by copying. The deleted C++ pass is read with
  `git show 6ed7fa6^:src/sema/lower/<path>`.
