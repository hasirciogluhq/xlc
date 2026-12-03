# Task

Open work, in order. The goal, the later tracks (own linker, units and the cache, compile-time
functions) and the rules are in docs/plan.md.

## State on 2026-12-02

- e2e on macOS arm64: 237 passed, 0 failed, none skipped (Docker, Rosetta and the cross
  targets included), with the xlc built by `xl build` and with the self-built xlc of stage 3.
  The Windows x86 programs also pass under Wine; macOS x86-64 under Rosetta.
- Self-host on macOS arm64 with std v1.6.2: xlc built by `xl build` (stage 1) builds xlc
  (stage 2), which builds it again (stage 3), and again (stage 4). Stages 2, 3 and 4 are the
  same bytes, and stage 3 passes e2e. test/selfhost/run.sh checks all of it; CI runs it on the
  five runners that build xlc (not on windows-11-arm, which has no `xl` tool and tests the
  x86-64 xlc of windows-2025).
- First gate, `hello.xl` with `--import std`: builds and runs.
- Second gate, the `xl` tool (xlang repository, `src/main.xl`, std v1.6.2): no error; it builds,
  runs, and with `XLC=<stage 3>` builds xlc. Its own tests were not run with it.
- CI passes on all six runners (macos-15, macos-15-intel, ubuntu-24.04, ubuntu-24.04-arm,
  windows-2025, windows-11-arm) since 68eadd6.
- The language is not complete: "Open bugs" lists wrong code and refused forms, "Missing
  checks" the diagnostics never raised. Both were found on 2026-12-02 with probe programs
  against the language reference (xlang-docs) and the diagnostic table.

## MIR code generation

User request 2026-12-02: code generation reads MIR (src/mir), not the HIR. No backward
compatibility: the HIR walk of each backend is deleted once its MIR path passes. Steps:
1. MIR carries what code generation needs: the type of every projection, the `asm` template,
   operands and clobbers, the landing pad (`unwind_body`) as blocks ending in `resume`, and the
   tie of a body to its function. The session keeps the MIR it builds for the analyses and
   hands it to code generation.
2. Shared analysis for the backends (src/codegen/common/mirinfo.xl): use counts, the temporaries
   that are folded back into the expression that reads them (so a backend selects trees, not one
   instruction per temporary), address-taken locals, loop weights.
3. arm64 selects from MIR; e2e and test/selfhost/run.sh pass; the HIR walk of arm64 is deleted.
4. The same for x86-64, i686 and arm32.
5. src/codegen/codegen.md and the MIR header comments describe the new state.

State: steps 1 to 5 are done. All four selectors (arm64, x86-64, i686, arm32) read function
bodies from MIR and their HIR walks are deleted; only the data.xl files read HIR, for the
constant initializers of globals. e2e and test/selfhost/run.sh pass. arm32 now has `try` and
landing pads (codegen.md "try" under the arm32 selector), and the stdlib (xl-std) has its
armv7 and i686 Linux branches. Open: MIR optimizations.

## Open bugs

Wrong code, a crash, or a form the language reference describes that is refused. None is
known: the ones found with probe programs on 2026-12-02 are fixed (see "Done").

## Missing checks

The diagnostic table (src/util/diagnostics.xl) describes these codes, but no check raises
them, so the program is accepted. The table was carried over from the C++ compiler; its checks
were not. Seen with a program on 2026-12-02:
- E0723: `C { v: 2 }` builds for a class with an `init`.
- E0701: `arr[5]` on a `[i32; 2]` builds and panics at run time.
- E0761: `defer { half(1)? }` builds.
- E0721: `struct Holder { t: Tok }` with a droppable class `Tok` builds.
- E0720: in `switch *p { case O.Some(t) { return t } }` the move out of a lent binding
  builds; the binding is a bitwise copy, so the payload then has two owners. A `?:` branch
  that is a field is copied the same way (src/lower/own.xl moveOut).

Never raised: no source file outside the table names these codes (checked with grep on
2026-12-03). The C++ compiler raised every one; most had a test. Where each was raised there
(read with `git show 6ed7fa6^:<path>`):
- E0504: src/sema/lower/expr/convert.cpp
- E0722: src/sema/lower/item/aggregate.cpp
- E0727: src/sema/lower/expr/expr.cpp, src/sema/lower/call/call.cpp
- E0731: src/sema/lower/item/impls.cpp (no test there)
- E0756: src/sema/lower/expr/field.cpp, src/sema/lower/expr/expr.cpp
- E0758: src/sema/lower/item/global.cpp, src/sema/lower/item/aggregate.cpp
- E0759: src/sema/lower/own/drop.cpp
- E0778: src/sema/lower/item/c_abi.cpp (no test there)
- E0779, E0781: src/sema/lower/expr/operators.cpp
- W0201, W0202, W0203: src/sema/sema/layout.cpp
- W0402: src/sema/lower/stmt/block.cpp
- W0770, W0771: src/sema/lower/stmt/iterate.cpp

E0716 covers a `const`, a `str`
and a read-only slice; a field of a `str` (`s.len = n`) goes through the same check. E0760
covers `return` only, as the reference says.

E0740 to E0746 (manifest, lock, packages, native files) are the `xl` tool's checks, not
xlc's (CLAUDE.md, "Scope"); their table entries can go when nothing in xlc names them.

## Cleanup

Any time, in commits of their own.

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
- **Unit tests.** test/unit runs with `XLC=<xlc> xl test` (test/unit/run.sh). The e2e programs
  that check a result the same on every OS and CPU move there.

## Done

- Diagnostics the reference describes, each with a program in test/unit/diag that must be
  refused (a row of `diagnostics` in test/unit/run.sh, run with `--check`; the rows moved there
  from test/e2e):
  - E0753, a second `@entry` (session/program.xl checkOneEntry): two_entries.xl.
  - E0752, an `@entry` with other parameters than `()` or `(i32, **u8)`, generic or a method;
    E0729, an `@init` or `@fini` with parameters, a return type, generic, a method or no
    function (lower/hooks.xl): entry_params.xl, entry_generic.xl, init_params.xl,
    fini_result.xl, init_method.xl.
  - E0716, an assignment to a `const` or a part of one, through a `str`, or through a read-only
    slice (diagnose.xl checkWritable): const_assign.xl, str_write.xl, slice_readonly.xl.
  - E0760, a `return` that converts an object of the frame to an interface, also inside a
    ternary, tuple or struct literal (diagnose.xl checkEscape): iface_stack.xl.
  - E0717, a string literal longer than its byte array (was E0708): byte_array_long.xl.
  - E0732, a type parameter of a generic impl that is no direct argument of its target
    (impls.xl checkImplParams): impl_param.xl.
- Unit tests: test/unit/*.test.xl on std/testing, run by test/unit/run.sh with a given xlc, in
  CI and before a release. Fixes for the xl-std suites (each with a unit test that fails
  without it):
  - `fn alias = target` resolved the alias's own name again and recursed until SIGSEGV; it now
    follows the target path (state.xl entryOf): fn_alias.test.xl.
  - An overloaded name as a value takes the overload of the wanted `fn` type (function.xl
    lowerName, typing.xl overloadByType): fn_values.test.xl.
  - A generic name as a value takes the instance of its written type arguments or of the wanted
    `fn` type (generics.xl genericValue): generic_fn_values.test.xl.
  - A string literal where `[u8; N]` or `[i8; N]` is wanted is its bytes, then zeros; longer
    than N is E0717 (diagnose.xl byteArrayLiteral): byte_arrays.test.xl.
  - An untyped `const` of a string, float or bool literal has the literal's type (typing.xl
    nameType): untyped_const.test.xl.
  - A `?:` branch with no type of its own (`Result.Ok(x)`) takes the context type, and so does
    the select: try_conditions.test.xl.
  - `do { } while f()? > 0` runs what the condition hoists on every test, not once before the
    loop (function.xl XS_DO_WHILE): do_while_try.test.xl.
  - A pointer payload (`Neg(*Expr)`) is one value: the sema interns the payload types of a
    variant as one record each (sema.xl, `internList`); the parts of `*T` were counted too:
    enum_pointer_payload.test.xl.
  - `E.V(x)` of a payload enum that is not generic has the enum's type, so an untyped `local`
    of it is not `void` (typing.xl payloadEnumNamed): payload_enum_local.test.xl.
  - A float, bool or `*u8` value enum member is its written constant; each was the integer 0
    (function.xl, queries.xl enumMemberConst): value_enums.test.xl.
  - A type of the root module as the argument of a generic type of another module
    (`Vec<Tracked>`): its name has no module key, so the other module did not find it (E0706
    at `sizeOf(T)`) and did not see that it needs drop. A qualified name without `::` is looked
    up in the root module (module_scope.xl entityByQName, methods.xl classLoc):
    root_type_args.test.xl.
  - A function of a namespace import as a value (`s.compareString`, call.xl namespaceValue),
    and a generic function with written type arguments (`compareDefault<T>`) has the type of
    its instance (typing.xl nameType). An argument with no type of its own no longer stops the
    instance of an `impl<T>` method from being found (generics.xl inherentInstance, E0404):
    fn_value_args.test.xl.
  - A generic impl (`impl<T> Iter<T> for Cell<T>`) is copied and lowered for each instance of
    its target, in whatever module the target is declared (impls.xl lowerGenericImpls); the
    itable of `Cell<i32>` was never defined (a link error): generic_impls.test.xl.
  - A method of a generic impl called on the concrete type (`cell.next()`) was E0709: the
    search skipped generic impls. It finds the copy for the instance and makes it when the call
    comes first (methods.xl searchImpls, impl_copies.xl implCopy). An inherent method of the
    same name wins (call.xl lowerCall): generic_impl_calls.test.xl,
    generic_impl_shapes.test.xl, diag/impl_no_fit.xl (E0709), diag/impl_ambiguous.xl (E0403).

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
- A `?` on a path that may not run (the right side of `&&` and `||`, a `?:` branch, a later
  value or `case` of a subject-less `switch`) runs only on that path: try_paths.xl.
- A base class of another module is seen: its methods and fields are found (the lowering read
  the base path from the flat AST instead of `types.strs`): imported_base.xl.
- An instance of a generic interface (`Getter<i32>`) has an interface record and its impl is
  named after it, so a value converts to it and calls through its itable: generic_iface.xl.
- `virtual` and `override` (src/lower/vtable.xl): the vtable of each class (slot 0 its drop
  glue, then the base's slots, an `override` in its base's slot), `CallVirtual` for a call, the
  drop through a base pointer by slot 0, E0712 and E0766; a `T(args)` construct carries its
  class so arm64 stores the vptr: virtual_calls.xl, diag/static_drop.xl, diag/bad_override.xl.
- User operators as statements and calls (src/lower/operators.xl): `a[i] = v` calls `fn []=`,
  `a++` / `a--` call `fn ++` / `fn --` (else `fn +=` with 1, else `a = a + 1`), `a += b` calls
  `fn +=` (else `a = a + b`), `a(x)` on a struct or class value calls `fn ()`:
  user_operators2.xl.
- A droppable `?` success value is dropped once: `$ok` has a drop flag, so one only read is
  dropped at the end of its block and one moved is dropped by its new owner; a hidden local
  receiver is not copied into a second temporary: try_drops.xl.
- test/selfhost/run.sh: stages 2 to 4 built from the tree, compared, and stage 3 run through
  test/e2e/run.sh. CI runs it after the e2e tests (ci.yml). The Windows link passes `/Brepro`
  to lld-link (src/driver/link.xl), so the time of the link is not in the image.
- The first CI run of the self-host check failed on every x86-64 runner: stage 2 panicked with
  "String: out of memory" on any program with an import. A value held in memory that came on
  the stack (the seventh argument and later) is one address word, but the x86-64 prologue
  copied the size of the value from the stack, over the slots of the parameters before it
  (src/codegen/x86_64/isel/func.xl genParams): `memTail` in test/e2e/many_args.xl.
- CI green on all six runners (68eadd6). The fixes on the way: `build/` made before
  `xl build`; the parser avoids `try` on Windows (the released xlc there rejects it); x86-64
  backends for the x86-64 runners; `findTool` splits PATH at `;` and adds `.exe` on Windows;
  qemu for the foreign Linux containers; nm only on macOS; c_abi peers built for the target's
  CPU, with arm64 and i686 runs on windows-11-arm.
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

1. "Missing checks", the tried ones first; each check with a program that must be refused
   (test/unit/diag/, a row of `diagnostics` in test/unit/run.sh).
2. e2e programs for the self-host fixes that have none yet: an array parameter across
   modules, the index of a pointer to an array, the order of parameter drop flags, tuple
   literals, `<<` and `>>`, a `str` define where `*u8` is wanted, `sizeOf` hidden by a function,
   `findInherent` over peer modules, a `declare`d or `export(c)` function linked under its own
   name, and a lowering error in an exe build that prints the diagnostic and exits 1.
3. Run the `xl` tool built by xlc through its own tests (xlang repository).
4. The xl-std suites (https://github.com/hasirciogluhq/xl-std, `test/unit/run.sh <xlc>`): with
   this tree these unit suites fail that pass with the release v1.0.0-rc.12, on every target.
   Each is a compiler regression since that release (the commit before MIR fails them too), not
   a stdlib bug; the tests use forms of the current language reference. overload, strings, try,
   enums, collections and generics pass now (see "Done"):
   - containers: the E0404 on `sortBy` is fixed (see "Done"). The suite still does not build:
     std/collections/deque.xl `grow` reads `fresh.capacity()` after `self.slots = fresh`, which
     is E0780 by the reference (rc.12 did not report it). That is fixed in xl-std: with the two
     lines swapped all 12 tests pass.
   - controlflow: "compound target evaluated once" gets 2 evaluations
   - text: "format specifiers" (the shortest large float)
   In the xl-std e2e suite (`test/e2e/run.sh <xlc>`), also passing with rc.12 (the five
   diagnostic rows pass now, see "Done"):
   - shared_hook load (macOS): the `@init` of a dylib does not run when it is loaded
   - archive (macOS only): "extract count"
5. The gaps below, then the codegen gaps.
6. Then the tracks of docs/plan.md: own linker (L), units and the cache (U), compile-time
   functions (C).

## Gaps

From the audit of 2026-11-16 (the deleted memory.md), less what "Open bugs" and "Missing
checks" now hold. Check each in the source before starting.

- The interface method signature check (E0713): src/lower/impls.xl.
- `switch` on a float, a string or a pointer is E0500 "not lowered yet". The reference allows
  only integers, bools and enums, so it needs a real diagnostic, not a lowering.
- Ownership: E0780 (src/analysis/moves.xl) is reported in some cases; check the rest.
- Across modules: a role registered twice (E0502), W0401, the overload list of an imported
  name.
- Sema: `checkStatements` (src/sema/checks.xl) skips the init and step of a C-style `for`,
  `defer` and the cases of a `switch`.
- Overloads: a byte-array parameter and a string literal; conversions to an interface
  (src/lower/overload.xl).
- Size: src/lower/function.xl has 1562 lines (split it); src/lang/parser/parser.xl has 4174.

## Codegen

Every backend lowers every MIR statement, rvalue and terminator kind, and every `__builtin_`
form the stdlib and the reference use is handled. The open gaps are in src/codegen/codegen.md:
- arm32: A32 only, no T32 (Thumb-2); no GOT accesses for symbols of other shared objects; no
  register allocator. `try` and landing pads are done, in the stdlib unwinder too.
- Windows: `--crt` is refused; imported data (`__imp_` slots) is not verified, only functions.
- i686 Windows `syscall` is E0714 by decision (no stable system call numbers there).
- x86-64 `asm`: an operand that is not a 64-bit register is E0714. `--emit=obj` of a program
  that imports std fails on `std/cpu/features::cpuidRaw` and `xcr0Low`; an exe build prunes
  them when unused (seen 2026-12-03 building xlc itself as an object).
- Not verified: argv from the real Windows command line through the stdlib role, and
  `syscall` arguments 5 to 8 on Windows.
