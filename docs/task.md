# Task

Open work, in order. The goal, the later tracks (own linker, units and the cache, compile-time
functions) and the rules are in docs/plan.md.

## State on 2026-12-02

- e2e on macOS arm64: 199 passed, 0 failed, none skipped (Docker, Rosetta and the cross
  targets included). The Windows x86 programs also pass under Wine; macOS x86-64 under Rosetta.
- First gate, `hello.xl` with `--import std`: 15 errors. 13 are E0709 on `for x in` over a
  `Vec` (group D), 2 are E0500 on closures (group F).
- Second gate, the `xl` tool: 216 errors on 2026-11-17 (groups below), not counted since.
- CI has failed on every push since 2026-11-16 (see "CI" below).

## First

- **CI.** Fixed in the tree, not yet seen on CI:
  - `build/` is created before `xl build` (ci.yml, release.yml).
  - The parser does not use `try` on Windows (src/lang/parser/parser.xl): the released xlc of
    windows-2025 rejects it. There the parser stops at the first syntax error.
  - The x86-64 runners (macos-15-intel, ubuntu-24.04, windows-2025) have a backend for their
    host now (src/codegen/codegen.md, "x86-64 and i686").
  - The run of 5c98902 passed on macos-15 and macos-15-intel. Fixed after it: xlc found no
    linker on Windows (src/driver/link.xl findTool split PATH at `:` and added no `.exe`); the
    Linux runners had no qemu for the other CPUs' containers (ci.yml, release.yml); GNU nm reads
    no Mach-O (run.sh checks with nm on macOS only). run.sh skips a container platform that
    Docker cannot run. The run of cda8526 passed on all five runners.
  - A windows-11-arm job tests the x86-64 xlc of windows-2025 on Windows on Arm (ci.yml); the
    arm64 PE programs run there for the first time. Not yet seen on CI.
- **Stale text.**
  - Comments that name deleted files: include/ (src/lang/preprocess/preprocess.xl,
    src/lang/macro/expand.xl, src/cli/console.xl, src/util/diagnostics.xl,
    src/util/source.xl, src/sema/types.xl) and docs-notes/ (src/lower/builtins.xl,
    src/lower/iterate.xl).
  - "twin of X.cpp" headers and "C++ pass" remarks in about 50 files. src/lower/call.xl shows
    "call it through the C++ pass" to the user as a hint.
  - The header comment of src/lang/compiler.xl names only the lexer, the preprocessor and the
    macro expander; the file imports much more.
  - README.md documents closures and the iterator protocol as working; the self-built xlc
    rejects both (E0500, E0709).
  - COMPILER-TAGS.md explains the tags with C++ examples.
  - src/codegen/codegen.md belongs in docs/ (CLAUDE.md); move it and the comments that name it.
  - .gitignore keeps `/.xmake/`, `compile_commands.json` and `/builtNewXlc`.
- **Unit tests.** There are none in xlang. `xl test` runs the installed xlc, so it cannot test
  this tree; it needs a way to run with a given xlc (xlang repository). Then the logic checks
  move to `xl test` as CLAUDE.md asks.

## Done

- x86-64 and i686 backends (src/codegen/x86, x86_64, i686; ELF64, ELF32, Mach-O x86_64 and COFF
  AMD64/I386 relocations): macOS, Linux, Windows and the generic OS, `syscall`, atomics, `try`,
  `__builtin_asm`. test/native/x86_encode.xl, x86_asm.xl; run.sh sections 2m, 2b, 3, 3b, 3c-x86,
  3d.
- A string literal where a `*u8` is wanted is typed as that pointer in the HIR (function.xl); the
  callee got the address of the `str` view. test/e2e/literal_ptr.xl.
- `Enum.Member` has the enum's type (typing.xl fieldType): `local c = Color.Green` was declared
  `void`. test/e2e/imported_enums.xl on the x86 targets.
- arm64 loaded `__builtin_unwindPads` and `__builtin_unwindPadCount` with a second low-12
  relocation (arm64/isel/expr.xl), so a panic found no landing pad. test/e2e/try_panic.xl.
- Type aliases keep their target: `parseTypeAlias` sets `hasType`, so sema interns the target
  (every alias resolved to nothing before, with wrong code and no diagnostic).
  test/e2e/type_aliases.xl.
- An enum of an imported module is named `m::E` in the HIR (items.xl lowerEnum), like its uses;
  the codegen found no enum and gave the type size 0. test/e2e/imported_enums.xl.
- The tag tooling (scripts/tags.sh, .githooks/pre-commit) scans `.xl`; COMPILER-TAGS.md is
  synced from it.
- Parameter packs (`..args`): src/sema/packs.xl, src/lower/pack.xl, test/e2e/packs.xl.
- Untyped global const typed by context (lowerName).
- Lazy methods of generic class instances, lowered on first call (items.xl lowerLazyMethods,
  builder `called` set); stale `fnDecl` pointer crash fixed (runFunction copies the decl).
  test/e2e/lazy_methods.xl.
- `impl I for T` methods called on the concrete type (`heap.free`): methods.xl findInherent,
  E0403 when two interface impls declare the name. test/e2e/impl_calls.xl.
- Layout queries resolve a type (queries.xl via exprToType + resolve + layoutOf): `sizeOf(T)`
  in instances, imported types, `[]u8`; unknown `offsetOf` field is E0709. test/e2e/layout_queries.xl.
- Overload ranges stay contiguous (sema pushOverload), `p[k]` of `**u8` is `*u8`, a ternary of
  string literals/nil takes a pointer type (pointerLiteral). test/e2e/overloads.xl.
- Generic methods (genericMethodInstance + lowerPendingMethods, env = method's + class
  instance's), function names typed `fn(..) -> R`, calls through fn values typed.
  test/e2e/generic_methods.xl.
- Lowering errors no longer crash the prune (emit.xl lowers and checks errors before the
  prune; lowering is lazy in hirModule). Test still to add: a program with a lowering error
  built as exe prints the diagnostic, exit 1.

## Second gate

Second gate: the self-built xlc builds the `xl` tool (xlang repo, `src/main.xl`, std v1.6.2):
216 errors on 2026-11-17. Groups, with counts and a source sample:
- A. Generic type alias as a return type: `type Done = Result<bool, Problem>`;
  `?` sees an empty return type (E0763 x30), `Result.Ok(true)` E0706 x2.
- B. Namespace import calls: `files.currentDir()` (`import files from ...`), E0706 x76.
- C. Methods of generic enums: `failure.isSome()` on `Option<T>`, E0709 x1 (impl<T> on enums).
- D. Iterator protocol: `for x in Vec<T>` / `*Vec<T>` / `for x, i in`, E0709 x~93.
- E. `switch` on a payload enum value with patterns: `case Result.Ok(v) { }`, E0500 x4.
- F. Closures: `|name: *String| { }`, nested closure args, E0500 x3.
- G. Method overload by argument type: String `equals(*String)` vs `equals(str)`, E0403 x1.
- H. A `str` const where `*u8` is expected: `sysOpenRead(NULL_DEVICE)`, E0708 x2.
- I. Pack args with no type (`println("{}", &absolute)`), E0708 x3: likely follow from A/B
  (the local's type comes from an unlowered call); recheck after them.

Notes on 2026-12-02:
- A: the cause was the lost alias target (see "Done"); recount to confirm the group is gone.
- E: a `switch` on a value whose type is an alias gave E0500 the same way; recheck with A.

Order (each needs the ones above it):
5. A: generic type aliases resolved everywhere a type is read (unlocks `?`, enum ctors).
6. B: namespace import calls and values (largest group, independent).
7. G, H: overload choice for method calls, str const to `*u8` (small, independent).
8. C: generic `impl<T>` blocks on enums/classes and `Option<*T>` returns.
9. D: iterator protocol (`iter()` + `next() -> Option<*T>`), needs C.
10. E: payload-enum `switch` patterns, needs A and C.
11. F: closures (also the 2 E0500 of hello.xl).
12. I: recheck; then rerun both gates (hello.xl, the xl tool).
13. Then the gaps below: virtual methods + vtable, interface E0504, cross-module bases,
    `switch` widening, ownership edges, the function.xl split.

## Gaps behind item 13

From the audit of 2026-11-16 (the deleted memory.md). Check each in the source before starting.

- Virtual method calls are E0709 (src/lower/call.xl); no vtable calls.
- Interfaces: the E0504 check (src/lower/interface.xl); generic interfaces.
- Generic impls and their per-instance copies (E0732), the interface method signature check
  (E0713) and the duplicate impl check (E0731): src/lower/impls.xl.
- Base classes from another module: the method lookup (src/lower/methods.xl) searches only its
  own module.
- `switch` on a float, a string or a pointer is E0500.
- `?`: inside a `defer` (E0761), the drop of `$ok` and the move out of `$try`, the right side
  of `&&`/`||`, a `?:` branch (src/lower/propagate.xl).
- Ownership: E0721 for a global that needs drop, E0758; check that E0780
  (src/analysis/moves.xl) is reported.
- Across modules: a role registered twice (E0502), W0401, the overload list of an imported
  name.
- Sema: `checkStatements` (src/sema/checks.xl) skips the init and step of a C-style `for`,
  `defer` and the cases of a `switch`.
- Overloads: a byte-array parameter and a string literal; conversions to an interface
  (src/lower/overload.xl).
- Size: src/lower/function.xl has 1385 lines (split it); src/lang/parser/parser.xl has 4129.

## Codegen

The open codegen gaps are in src/codegen/codegen.md: the "Gap" lines of the arm64 calling
convention, the arm32 selector and Windows arm64, and the "Open" line of "Status".
