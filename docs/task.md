# Task

Open work, in order. The goal, the later tracks (own linker, units and the cache, compile-time
functions) and the rules are in docs/plan.md.

## State on 2026-12-02

- e2e on macOS arm64: 219 passed, 0 failed, none skipped (Docker, Rosetta and the cross
  targets included), with the xlc built by `xl build` and with the self-built xlc of stage 3.
  The Windows x86 programs also pass under Wine; macOS x86-64 under Rosetta.
- Self-host on macOS arm64 with std v1.6.2: xlc built by `xl build` (stage 1) builds xlc
  (stage 2), which builds it again (stage 3), and again (stage 4). Stages 2, 3 and 4 are the
  same bytes. The command, from the repository root:
  `<xlc> src/main.xl -M std=<std> --import std -DfeatureDefaultAllocator=true
  -M github.com/hasirciogluhq/xl-std=<cache>/src -o <dir>/xlc`.
- First gate, `hello.xl` with `--import std`: builds and runs.
- Second gate, the `xl` tool (xlang repository, `src/main.xl`, std v1.6.2): no error; it builds,
  runs, and with `XLC=<stage 3>` builds xlc.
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
  - A windows-11-arm job tests the x86-64 xlc of windows-2025 on Windows on Arm (ci.yml). Its
    first run (65e103e) passed every arm64, x86-64 and i686 PE program; c_abi failed because its
    peer was built for arm64 while xlc built x64. Fixed in run.sh, with c_abi runs for arm64 and
    i686 added. Not yet seen on CI.
- **Stale text.**
  - Comments that name deleted files: include/ (src/lang/preprocess/preprocess.xl,
    src/lang/macro/expand.xl, src/cli/console.xl, src/util/diagnostics.xl,
    src/util/source.xl, src/sema/types.xl) and docs-notes/ (src/lower/builtins.xl,
    src/lower/iterate.xl).
  - "twin of X.cpp" headers and "C++ pass" remarks in about 50 files. src/lower/call.xl shows
    "call it through the C++ pass" to the user as a hint.
  - The header comment of src/lang/compiler.xl names only the lexer, the preprocessor and the
    macro expander; the file imports much more.
  - COMPILER-TAGS.md explains the tags with C++ examples.
  - src/codegen/codegen.md belongs in docs/ (CLAUDE.md); move it and the comments that name it.
  - .gitignore keeps `/.xmake/`, `compile_commands.json` and `/builtNewXlc`.
- **Unit tests.** There are none in xlang. `xl test` runs the installed xlc, so it cannot test
  this tree; it needs a way to run with a given xlc (xlang repository). Then the logic checks
  move to `xl test` as CLAUDE.md asks.

## Done

- Self-host and the second gate (see "State"). The fixes with an e2e program that fails
  without them (the others are in "Next"):
  - `new T(args)` runs the chosen `init`, `new(p) T`: new_init.xl;
  - user operators (operators.xl): user_operators.xl;
  - the statements a condition hoists run before the `if` and on every `while` test:
    cond_prelude.xl;
  - itables of impls in the root and in imported modules: imported_impls.xl;
  - nested struct literals keep their fields: nested_literals.xl;
  - array lengths written as names, `[v; N]`: array_lengths.xl; `for v in [a, b]` and the
    element type of a list: array_literals.xl;
  - a receiver reached through a pointer is a place, not a temporary: pointer_receivers.xl;
  - a payload `switch` moves the payload out of its owner, a variant moves its values, `r?`
    moves `r`: switch_moves.xl; `c ? a : b` moves the branch it takes: select_moves.xl;
  - a call through a function-pointer field has the field's return type: fn_fields.xl;
  - a function named `syscall` is called: syscall_shadow.xl;
  - calls through a namespace import (`files.isDir(&p)`): namespace_calls.xl;
  - closures (closure.xl): closures.xl; the iterator protocol (iterate.xl): iter_protocol.xl;
    methods of `impl<T>` blocks: impl_generic.xl.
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

## Next

1. e2e programs for the self-host fixes that have none yet: an array parameter across
   modules, the index of a pointer to an array, the order of parameter drop flags, tuple
   literals, `<<` and `>>`, a `str` define where `*u8` is wanted, `sizeOf` hidden by a function,
   `findInherent` over peer modules, and a `declare`d or `export(c)` function linked under its
   own name.
2. A self-host check in CI: stage 2 and stage 3 built and compared, on each runner.
3. Run the `xl` tool built by xlc through its own tests (xlang repository).
4. The gaps below.

## Gaps

From the audit of 2026-11-16 (the deleted memory.md). Check each in the source before starting.

- Virtual method calls are E0709 (src/lower/call.xl); no vtable calls.
- Interfaces: the E0504 check (src/lower/interface.xl); generic interfaces.
- Generic impls and their per-instance copies (E0732), the interface method signature check
  (E0713) and the duplicate impl check (E0731): src/lower/impls.xl.
- Base classes from another module: the method lookup (src/lower/methods.xl) searches only its
  own module.
- `switch` on a float, a string or a pointer is E0500.
- `?`: inside a `defer` (E0761), the drop of `$ok` (an unused droppable success value leaks),
  the right side of `&&`/`||`, a `?:` branch (src/lower/propagate.xl).
- A payload `switch` on a field, element or pointee lends the payload: moving a binding out of
  it is not reported (src/lower/sum.xl). A `?:` branch that is a field is copied, not reported
  (src/lower/own.xl moveOut).
- Ownership: E0721 for a global that needs drop, E0758; check that E0780
  (src/analysis/moves.xl) is reported.
- Across modules: a role registered twice (E0502), W0401, the overload list of an imported
  name.
- Sema: `checkStatements` (src/sema/checks.xl) skips the init and step of a C-style `for`,
  `defer` and the cases of a `switch`.
- Overloads: a byte-array parameter and a string literal; conversions to an interface
  (src/lower/overload.xl).
- Size: src/lower/function.xl has 1562 lines (split it); src/lang/parser/parser.xl has 4174.

## Codegen

The open codegen gaps are in src/codegen/codegen.md: the "Gap" lines of the arm64 calling
convention, the arm32 selector and Windows arm64, and the "Open" line of "Status".
