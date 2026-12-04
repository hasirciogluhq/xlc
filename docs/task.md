# Task

Open work, in order. The goal, the later tracks (own linker, units and the cache, compile-time
functions) and the rules are in docs/plan.md.

## State on 2026-12-04

Verified on macOS arm64 with std v1.6.2, on the tree with all the fixes of 2026-12-04 (see
"Done"), the open bugs included (test/selfhost/run.sh `--xl` on that tree: the fixpoint,
unit, e2e 286 passed, and the xl tool's 104 tests):
- test/unit/run.sh: 111 diag programs ok, 32 of 32 test files pass, with the xlc built
  by `xl build` and with stage 3. test/native/run.sh passes. scripts/tags.sh check is ok.
- e2e: 286 passed, 0 failed, none skipped (Docker, Rosetta and the cross targets included),
  with stage 3. The Windows programs of test/e2e/two_libs.xl, which run.sh runs on Windows
  only, were built for x86-64, i686 and arm64 and the first two run under CrossOver.
- Self-host: xlc built by `xl build` (stage 1) builds xlc (stage 2), which builds it again
  (stage 3), and again (stage 4). Stages 2, 3 and 4 are the same bytes. Through the `xl` tool
  (xlang `development`, 208a856): stage 3 builds `xl`, that `xl` builds stage 3 byte for byte,
  and it passes the xl tool's test/run.sh (104 passed, 0 failed). test/selfhost/run.sh
  `--xl <dir>` checks all of it; CI runs it on the five runners that build xlc (not on
  windows-11-arm, which has no `xl` tool and tests the x86-64 xlc of windows-2025).
- test/selfhost/cross.sh (by hand, on the same tree): the chains for macOS x86-64, Linux
  x86-64 and arm64, and Windows x86-64 (with XLC_WIN_LLVM) reach the fixpoint (24 passed,
  0 failed).
- `--check` of every module of std v1.6.2 gives the same diagnostics as before the fixes
  (236 modules with `-DfeatureDefaultAllocator=true`, 215 of them clean).
- xl-std (copy of its main branch, on the tree before the second round of fixes; not run
  again): unit 55 passed, 1 failed (containers, see "Next"); e2e
  117 passed, 1 failed (diag/entry_order, see "Next"), 1 skipped (packages: no xlang CLI).
  The compiler before the fixes gave unit 53/3 and e2e 116/2, with the same failures plus
  controlflow, text and Darwin/shared_hook load.
- First gate, `hello.xl` with `--import std`: builds and runs. Second gate, the `xl` tool:
  see Self-host.
- CI passed on all six runners (macos-15, macos-15-intel, ubuntu-24.04, ubuntu-24.04-arm,
  windows-2025, windows-11-arm) at 34e427d, with the workflows of 2026-12-04 (the xl chain,
  the release of stage 3).
- The language is not complete: "Open bugs" lists wrong code and refused forms, "Missing
  checks" the forms a diagnostic still misses.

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
known; the bugs of 2026-12-04 are fixed (see "Done"). Known limit: the lent `switch` check
sees a change of the place in the arm's own code. A write through another pointer to the same
place, or in a called function (`reset(p)`), is not seen: that needs an alias analysis, and a
rule that took every call with `p` or `self` as a change would refuse `self.method()` in the
arms of the stdlib.

## Missing checks

Every code of the diagnostic table (src/util/diagnostics.xl) is now raised by some check
(grep on 2026-12-04), except E0740 to E0746. Those (manifest, lock, packages, native files)
are the `xl` tool's checks, not xlc's (CLAUDE.md, "Scope"); their table entries can go when
nothing in xlc names them. No form a raised code misses is known.

E0721 covers a field of a generic struct instance that needs drop only through a type
argument (`key: K` of `Entry<String, V>`). std v1.6.4 declares the `Entry<K, V>` of
collections/btreemap.xl as a class, so `BTreeMap<String, V>` builds with it; with std v1.6.2,
where it is a struct, such a map is refused. xlc uses std v1.6.4 (xlang.toml).

E0727 is complete: a hook that shares its name with an overload is refused only when a call
or a value use picks the hook, as the reference says (an `@entry` function can be
overloaded). No rule forbids an overload of an `@init` or `@fini` function (decided on
2026-12-04).

E0716 covers a `const`, a `str`, a read-only slice and a lent `case` binding that needs drop;
a field of a `str` (`s.len = n`) goes through the same check. E0760 covers `return` only, as
the reference says.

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

- Generic overloads follow C++ partial ordering: of generic overloads of one cost the most
  specialized wins (`f<T>(x: *T)` over `f<T>(x: T)`), typing.xl mostSpecialized over
  generics.xl atLeastAsSpecialized; neither more specialized is E0403. A plain overload still
  wins a tie (test/unit/generic_overloads.test.xl, test/unit/diag/generic_overloads_ambiguous.xl).
- The lent `switch` check covers a closure that captures a binding after the change, and a
  use earlier in a loop that goes round again after the change. A change followed by
  `return`, `break` or `continue` no longer makes the code after its block stale; after a
  `break` the bindings are stale past the loop. The state is a LentTrack per function body,
  loops enter through Lowerer.enterLoop (test/unit/diag/lent_switch_place_write.xl).
- A use of a lent `case` binding after its arm assigned the switched place, or moved the
  local the place is a field of, is E0780: the assignment dropped the payload the binding
  views (a use after free). sum.xl tracks the arms that bind a droppable payload,
  diagnose.xl markLentWrite and own.xl markLentMove mark their bindings stale
  (test/unit/diag/lent_switch_place_write.xl).
- A name with two or more generic overloads: chooseOverload (src/lower/typing.xl) weighs
  every generic overload, written type arguments pick by arity (writtenGeneric), a value use
  tries each. The second generic overload's instances are named `f$2<T...>`
  (src/sema/instances.xl overloadMark), so they no longer clash with the first's
  (test/unit/generic_overloads.test.xl, test/unit/diag/generic_overloads_ambiguous.xl).
- A `const` or `global` of the root module that is not exported is a file-local symbol in
  every backend's data.xl, so a program and an xlang object or archive that both declare one
  link (test/e2e/two_objects.xl).
- A diagnostic is shown and counted once per code, message and primary span
  (DiagnosticEngine.isRepeat): a generic function reported W0601 and W0770 once per instance
  (test/unit/diag/generic_warning_once.xl). test/unit/run.sh fails a program that reports
  one code twice at one place, and checks `// expect-message:` text.
- E0723 names a class of another module as the program spells it (`NeedsArg`), not with its
  module key (test/unit/diag/init_literal_cross.xl).
- An exported `const` or `global` read through a namespace import (`m.K`, `m.G`) is a value:
  namespaceValue (src/lower/call.xl) rewrote only functions, so it was E0706 "`m` has no
  lowered form here" (test/unit/namespace_values.test.xl).
- An integer literal at or above 2^63 is positive in the constant evaluator: evalConst
  (src/sema/const_eval.xl) sign-extended it, so `[u8; 0xFFFFFFFFFFFFFFFF >> 62]` was E0707
  and `arr[18446744073709551615]` said "index -1" (test/unit/wide_literals.test.xl).
- The reference (xlang-docs, commit 2a34f8c of its main branch) says what the compiler does:
  lent `case` bindings (views of the place, E0716 on direct writes), the `init` of the
  nearest base and E0722 at a class without one, E0723 through a base's `init` and on
  `new T { ... }`, W0770, E0780 and E0781 on a by-value `next`, user operators (the names,
  `fn <<T>`, E0781 on an impl operator), compound targets evaluated once and through
  `fn []`/`fn []=`, a plain overload against one generic overload, the load hooks of a
  shared library on every OS and the hook table of an image. known-limitations.md lost
  "No `DllMain`", "macOS dylib `@fini` needs an unload" and "One init table per
  executable". The @grammar tag of parseOperatorName lists the compound operators.
- `--incremental` writes one object per module. The HIR builder never set
  `XlcHirFunction.module` or `XlcHirGlobal.module`, so the root object held the whole
  program. Now a function or global names the module it is lowered for; a generic instance,
  its closures and hidden consts, and drop glue go to the root object, whose hash takes in
  every module, because whichever module asks first makes them (lower/state.xl objectModule).
  The prune keeps every function and global outside the root module (hir/prune.xl), so an
  object does not depend on what other modules call, and a module's object defines only the
  vtables and itables its code names (*/isel/data.xl emitTables). The cache key takes in the
  hash of the compiler's executable, so an object another build of the same version wrote is
  not reused (cli/incremental.xl compilerId). xlc built with `--incremental` builds xlc byte
  for byte as the whole-program build does: test/e2e/run.sh section 2i (one object per
  module, reuse, a root change, another compiler build).
- A spurious E0703 "`Derived` contains itself by value" that depended on the length of an
  imported module's key: layoutOfName took its name as a view into the module's string pool,
  the pool moved while the layout was computed, and the in-progress mark was cleared under
  the moved bytes, so the next layout of the class saw it still in progress. The name is now
  an owned copy; the `define` and `enum` in-progress marks intern their key once for the same
  reason (sema/layout_calc.xl, const_eval.xl, enums.xl): diag/base_init_chain_cross.xl, whose
  helper is now init_chain_helper.xl, the name that triggered it.
- A member that the module of a namespace import does not export (`m.nosuch()`, `m.nosuch`)
  is E0706 "`m` has no member `nosuch`" at the member; it was "`m` has no lowered form here"
  at `m` (call.xl namespaceMissing). An `// expect:` code in test/unit/diag may name a column
  (`error[E0706]@17`): diag/namespace_member.xl.
- ELF and Mach-O ran only the `@init` and `@fini` hooks of the object whose `_xl_initAll`
  the linker kept (a macOS program with two library objects exited 245 instead of 0). Every
  object now adds a pointer to its (init, fini) pair to a hook table: ELF `xl_hooks` with the
  linker's hidden `__start_` and `__stop_` bounds, Mach-O `__DATA,__xl_hooks` (no dead strip)
  with `section$start$` and `section$end$`. `_xl_initAll` and `_xl_finiAll` walk the image's
  own table, and a program runs its own hooks after those of the objects it links (fini in
  reverse), as on Windows, on every CPU (arm32 got a walker). Windows: a DLL exports the
  `export(c)` functions of prebuilt objects added to the link; each library object names
  them in `.drectve` `/EXPORT` directives, the driver's `/export` list is gone, and a
  program link adds `/noimplib`. test/e2e two_libs runs on macOS (native and Rosetta) and in
  the Linux containers (program and shared library), and its host calls a function of the
  added object.
- A lent `case` binding names the payload inside the place instead of a bitwise copy
  (decided on 2026-12-04): a hidden `$view` pointer, read through like a closure capture,
  and the switch subject is the place's address (sum.xl lowerSumSwitch). A method with a
  pointer `self`, a `push` on a lent `Vec` and a write through `&x` reach the place, and
  nothing is dropped twice; direct writes stay E0716 and moves E0720: lent_alias.test.xl.
- Class and iterator rules decided on 2026-12-04, each with a test that fails without it:
  - A class without an `init` whose nearest base with an `init` has none without arguments
    is E0722 at the class name; it was built zeroed. `T { ... }` and `new T { ... }` of a
    class whose base declares an `init` are E0723 (items.xl checkInitDrop, diagnose.xl
    checkNoInit): diag/base_init_no_init.xl, diag/init_literal_base.xl.
  - A `for` over an iterator that needs drop, returned by `iter` by value, whose `next`
    takes `self` by value, is E0780 at the iterable. It was W0770, and every call moved and
    dropped the iterator (iterate.xl lowerIterate): diag/next_by_value_drop.xl,
    diag/next_by_value_class.xl.
- A name with plain overloads and one generic overload is chosen by conversion cost over all
  of them (decided on 2026-12-04, the C++ rule): the generic instance wins only when it is
  strictly cheaper, so a plain overload wins a tie. Operators and derived comparisons follow
  it, an operand is passed by address per the chosen overload, and the name as a value takes
  the plain overload of the wanted `fn` type, else the generic instance (typing.xl
  chooseOverload, operators.xl byPointer, function.xl). `fn <<T>` parses as `<` with type
  parameters, and a generic operator whose name holds `<` gets its type env (parser/items.xl
  parseOperatorName, instances.xl envOf): generic_overload_mix.test.xl,
  diag/overload_generic_mix.xl.
- A lent `case` binding is read-only as a whole (decided on 2026-12-04): a write to a field
  or element of one at any depth, to one that needs no drop, or to one a closure captures is
  E0716; a write through a pointer or slice the payload holds stays allowed (diagnose.xl
  checkNotLent, every binding of a switch on a place is in `lentLocals`):
  diag/lent_write_part.xl, lent_views.test.xl.
- Tool side, fixed on 2026-12-04, each with a test that fails without it:
  - `--incremental` links and runs: the root module's object carries the boot code (main,
    _start, the hook runners); every object was selected with `hasOnly` and none had it
    (*/isel/index.xl select): test/e2e/incremental.xl (run.sh sections 2 and 3b).
  - `--link-arg -X` takes the next word as its value like every other option; only
    `--link-arg=-X` was read (cli.xl parseArgs): cli_values.test.xl.
  - `--dump-layout` without a type name prints every struct and class that is not generic:
    collect() tested genericFirst instead of genericCount (sema.xl): run.sh section 5.
  - Windows: two xlc objects without an `@entry` in one link (two library objects in a DLL or
    a program) no longer give lld-link "duplicate symbol" for `_xl_initAll`, `_xl_finiAll`
    and `_DllMainCRTStartup`. The default of a weak code definition is one
    `.weak.<name>.default` in every object, a COMDAT select-any jump thunk (coff/index.xl). The
    thunk is relocated against a symbol at the body with a zero field: lld-link ORs an arm64
    BRANCH26 distance into the field, so an addend there sent the arm64 DLL entry to a wrong
    address.
    `_xl_initAll` and `_xl_finiAll` walk a per-link hook table in `.rdata$xlhk*`
    (*/isel/data.xl emitHookTable, emitWalker), so the `@init` and `@fini` hooks of every
    object run, those of linked objects before the program's; only one object's hooks ran
    before: test/e2e/two_libs.xl, two_libs_host.xl.
- Missing forms of diagnostics, added on 2026-12-04, each with a test that fails without it:
  - W0770: a class whose inherent `next` takes `self` by value is warned about like a struct
    (a class value is copied, so the loop never ended). An iterator that needs drop and that
    `iter` returns is moved into every call and is warned about too; behind a pointer it
    stays E0781 (lower/iterate.xl): diag/next_by_value_class.xl.
  - E0701: a module `const` (own or imported) with a constant initializer is a constant
    index, alone or in an expression. `Sema.readConsts` lets `evalConst` read it for the
    index check only, so `define` and enum values still read no `const` (lower/diagnose.xl,
    sema/const_eval.xl): diag/index_const_global.xl. A `const` in a block with a constant
    initializer is one too: its scope entry keeps the value (ScopeEntry.constValue) and
    `evalConst` reads it through `Sema.blockConstNames`, so it hides a module `const` of the
    same name: diag/index_const_block.xl.
  - E0722: a second `drop` in a class is E0722, not E0401, in generic classes too; the table
    entry says a class has at most one `drop` (lower/items.xl): diag/drop_twice.xl.
  - E0779 is checked on each instance of a generic comparison operator: an operand written
    `o: T` that an argument makes a value is reported once per location (operators.xl
    checkComparisonInstance, run when an instance is lowered): diag/compare_instance.xl.
    The methods of a class instance and the operators of an inherent `impl<T> P<T>` (generic
    functions the parser makes, lowered only when called) are checked when the instance is
    made (items.xl lowerInstanceItem, operators.xl checkComparisonMethods and
    checkInherentComparisons): diag/compare_lazy_methods.xl.
  - E0781 also covers an operator of an inherent impl whose bare `self` takes a droppable
    `*p` (`*p + x`, `-*p`); it was E0720. A module-level operator stays E0720 (operators.xl
    selfOperandBehindPointer): diag/self_value_operator.xl.
  - W0402 covers closure parameters, pack-loop names (once per loop) and imports that bind a
    registered name to another declaration or to a module (compilation.xl
    warnImportShadows); a body lowered per instance warns once:
    diag/register_shadow_forms.xl.
- Refused forms, fixed on 2026-12-04, each with a test that fails without it:
  - `E.B`, a variant without data of a payload enum that is not generic, has the enum's type
    (typing.xl fieldType). It was void, so `local b = E.B`, a `?:` branch, a tuple element, a
    generic argument or a closure result of it failed with E0714 in the code generator, or
    with E0404 or E0708 earlier: payload_enum_local.test.xl.
  - A variant of an enum of a namespace import (`m.Opt.None`, `m.Opt.Some(1)`, `m.Color.Red`,
    `m.Shape.Circle(5)`) works as a value and as a `case` pattern, with and without a target
    type. Only a plain name was taken as the enum (call.xl typeHeadName), and the constant
    evaluator now reads `ns.E.Member`. It was E0706 "`m` has no lowered form here" for
    generic and other enums alike: namespace_variants.test.xl.
  - A module-level generic `fn ==<T>` next to plain `operator==` overloads made every `==` on
    structs E0709, and a plain call of a name with plain and generic overloads was E0404:
    `functionDecls` hides such a set. A plain overload that fits now wins and the one generic
    overload is instantiated otherwise, for every operator (derived `!=`, `>`, `<=`, `>=`
    too) and plain calls (typing.xl mixedCall, operators.xl candidates). The instance is made
    from the generic declaration itself, not the name's first one (instances.xl
    instantiateItem, envOf): generic_overload_mix.test.xl.
- A call of a name that no scope knows (`println("x")` without its import) is E0706
  "unknown name" at the name, in `--check` and in a build (call.xl lowerNamedCall); it
  passed `--check` and a build failed late with E0714 "a call of an unknown function":
  diag/unknown_call.xl.
- Wrong-code fixes of 2026-12-04, second round, each with a test that fails without it:
  - A derived `init` runs the argument-less `init` of the nearest base class that declares an
    `init`, and a class without an `init` built with `T()` runs it too. Only the direct base
    was asked, so `A.init` never ran under a middle class without an `init`, and E0722 was
    missed past one (lower/methods.xl initHolder): derived_init.test.xl,
    diag/base_init_chain.xl, diag/base_init_chain_cross.xl.
  - Not a place: an assignment or compound assignment to a field of a value a call returns,
    or to the value a `fn []` without `fn []=` returns (`getBox().n += 1`, `h[i] = v`,
    `h[i].x op= v`), is E0709 (assign.xl checkPlace). These statements built and wrote to a
    temporary, and the compound form ran the call twice: diag/assign_not_place.xl.
  - `g[i] op= v` through `fn []` and `fn []=`: an element type's own `fn op=` or `fn ++` runs
    on a hidden copy of `g[i]` that `fn []=` stores; the result was lost on the temporary. A
    receiver that runs code and is not a place is kept as `&recv`, so it is computed and
    dropped once. A droppable index would be moved into both operators and is E0780:
    index_compound_once.test.xl, diag/index_compound_drop.xl.
  - E0716 on a `const` written through a user operator: `K[i] = v` through `fn []=`, and
    `K op= v`, `K++` through `fn op=` or `fn ++` on a target with no call in it (assign.xl
    lowerAssign, lowerCompound): diag/const_user_operator.xl.
  - An assignment to a lent `case` binding that needs drop
    (`switch *p { case O.Some(t) { t = v } }`, also `op=`, `++`, `--`) dropped the payload
    the place still owns and leaked the new value; it is now E0716 (diagnose.xl
    checkNotLent). The enum name of a `switch` dangled once an arm interned a type
    (sum.xl lowerSumSwitch): diag/lent_assign.xl.
  - `&(c ? a : b)` is `c ? &a : &b`: a temporary branch lives in a hidden local, dropped once
    at the end of its block and only when its branch ran, and a place branch is the place
    itself. It was spilled to a copy nothing owned, so a temporary leaked and a write missed
    the place: select_address.test.xl.
- Fixes of 2026-12-04, each with a test that fails without it:
  - The target of a compound assignment (`op=`, `++`, `--`, built-in or user operators) is
    evaluated once: a target that runs code is kept as `&target` in a hidden `$lhsN`
    (assign.xl lowerCompound). `g[i] op= v` on a type with `fn []` and `fn []=` calls
    `operator[]=(g, i, operator[](g, i) op v)`; it wrote to the temporary before, and it keeps
    E0716 on a `const`: compound_target_once.test.xl, diag/const_index_compound.xl.
  - Float literals are read with one rounding to the nearest double (std/str/num.toF64,
    lexer/numbers.xl); `1e300` was four ulps high, and DBL_MAX, the smallest normal and the
    subnormals were E0001. Subnormal literals are now accepted (rc.12 refused them because
    macOS strtod sets ERANGE): float_literals.test.xl, diag/float_too_large.xl,
    diag/float_too_small.xl.
  - The `@init` hook of a dylib runs when it is loaded: on Mach-O the boot symbols are
    private externals (N_PEXT, obj `Sym.hidden`); dyld bound the dylib's call to the host's
    `_xl_initAll`: test/e2e/dylib_hooks.xl (run.sh section 3d, macOS).
  - macOS links no longer warn "ignoring duplicate libraries: '-lSystem'"
    (driver/link.xl): test/e2e/mac_system.xl.
  - A Windows program linked with a second xlc object (found by the xl tool's test "build
    links a prebuilt object" on windows-2025): both objects defined the weak
    `_DllMainCRTStartup` and the same default `.weak._DllMainCRTStartup.default`. The default
    now ends in the object's first strong global (coff/index.xl), and an object with an
    `@entry` has no DLL entry (*/isel/data.xl emitBoot): test/e2e/two_objects.xl.
  - x86-64 and i686 `asm` operands at any register width, the `{k:l|x|e|r}` modifiers, and
    clobbers that keep `reg` operands out and save callee-saved registers (x86/asm
    expandTemplate). `--emit=obj` of a program that imports std works for x86-64:
    test/e2e/asm_widths.xl, test/native/x86_asm.xl.
  - A derived class with an `init` over a base with an `init` crashed the compiler
    (function.xl baseInitOf): derived_init.test.xl.
  - xl.layout records written by `--layout-record` are read back (sema/layout.xl): the reader
    looked for `type=` keys: the programs of diag/layout/.
  - Drops: a `?:` of locals used as a receiver, switch subject, discarded value or iterated
    value was dropped twice; tuple literals copied their droppable locals;
    `local (a, b) = make()` never dropped its elements; drop flags were not reset between
    functions: owned_copies.test.xl.
- test/unit/diag: each program names the diagnostics it expects in `// expect:` comments on
  the lines that get them (`// expect-file:` for one without a line), and test/unit/run.sh
  runs every file there. The row tables are gone; a diagnostic on another line, or one the
  program does not name, now fails the test.
- The parser recovers after a syntax error on Windows too: it uses no `try` there (rc.12
  rejects it), so `failAt` halts the parse, every open construct returns, and the recovery
  site resumes at the error and resynchronizes (parser.xl `resume`). Only the first error of
  a file was reported: diag/syntax_error.xl names all four on every OS.
- A diagnostic about a whole function points at its name: the HIR function carries the span
  (builder.xl FnBuild.span). E0753 and W0301 for a function had no line:
  diag/two_entries.xl, diag/c_struct_value.xl. W0301 for a `declare`d global still has none.
- Checks of 2026-12-04, each with a program in test/unit/diag that the baseline accepted:
  - E0720, a move out of a lent `case` binding, a `?:` branch that is a place, `?` on a
    droppable place, a droppable field in a tuple literal, `local (a, b) = <place>` (own.xl):
    lent_return, lent_argument, lent_nested, select_field, select_receiver, try_place,
    tuple_field, tuple_apart_place.
  - E0723, a field literal `T { ... }` or `new T { ... }` of a class with an `init`:
    init_literal, init_new_literal, init_literal_generic.
  - E0701, a constant index outside a fixed array, a constant slice end past its length:
    index_const, index_const_expr, index_const_ptr, index_const_negative, index_const_global,
    index_const_block, slice_const_end.
  - E0761, `?` in a `defer` body: defer_try, defer_try_arg.
  - E0721, a struct field or global that needs drop, an array of a droppable type:
    struct_drop_field, struct_drop_tuple, struct_drop_generic, struct_drop_type_arg, global_drop, array_drop_local,
    array_drop_param, array_drop_field, array_drop_global, array_drop_payload,
    array_drop_generic, array_drop_tuple_local, array_drop_closure_param. Forms still
    accepted: static_checks_accept.test.xl.
  - E0504, a conversion to an interface the type has no impl of: iface_no_impl,
    iface_no_impl_inst, iface_no_impl_generic, iface_no_impl_cross.
  - E0731, a second impl of an interface for a type: impl_twice, impl_twice_generic,
    impl_twice_cross.
  - E0722, an `init` with a return type, a `drop` with parameters, a result or `virtual`, a
    derived `init` whose base `init` needs arguments: init_ret, init_ret_generic,
    drop_params, drop_ret, drop_virtual, base_init, base_init_cross.
  - E0758, a droppable payload enum as a struct field or global: enum_field,
    enum_field_generic, enum_field_cross, enum_global.
  - E0759, an array of a droppable payload enum: enum_drop_array.
  - E0727, a call or value of an `@init`, `@fini` or `@entry` function: hook_call,
    entry_call, hook_value.
  - E0756, a generic enum variant with no expected instance: variant_no_target,
    variant_bare_no_target.
  - E0779, a comparison operator with a by-value operand: compare_by_value,
    compare_impl_self, compare_class, compare_generic, compare_instance,
    compare_lazy_methods (accepted: generic_compare.test.xl,
    expression_forms.test.xl).
  - E0781, a by-value droppable `self` through a pointer: self_value_pointer,
    self_value_deref.
  - E0778, an `export(c)` or `declare` function with a struct by value used as a `fn` value:
    c_struct_value.
  - Warnings (the program is accepted, exit 0): W0402 register_shadow, W0770
    next_by_value, W0771 iter_and_next, W0201 layout/unknown, W0202 layout/record_fields,
    W0203 layout/record_scheme.
- The release ships stage 3, the compiler built by itself (the release job of ci.yml publishes
  the archives the chains of the same run packaged, `test/selfhost/run.sh -o`). With
  `--xl <xlang checkout>` the self-host check builds the `xl` tool with stage 3, builds stage 3
  again through it, and runs the xl tool's test/run.sh; CI checks out xlang `development` into
  build/xlang for it.
- test/selfhost/cross.sh runs the self-host chain on a Mac for macOS x86-64 (Rosetta), Linux
  x86-64 and arm64 (Docker) and Windows x86-64 (CrossOver, with Windows lld-link.exe and
  llvm-dlltool.exe in XLC_WIN_LLVM). By hand, not in CI.
- Diagnostics the reference describes, each with a program in test/unit/diag that must be
  refused (run with `--check` by test/unit/run.sh; the programs moved there from test/e2e):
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
- E0721 on a field of a generic struct instance that needs drop only through a type argument,
  reported at the field with the instance named (items.xl checkFieldDrop):
  diag/struct_drop_type_arg.xl. static_checks_accept.test.xl holds the droppable argument in a
  generic class now.
- Split by concern, the text of each function kept: src/lower/function.xl (2088 lines) into
  function.xl (the other statements and the expression walk), control.xl (loops, jumps, `for`,
  `switch`, `defer`, `try`, short-circuit) and assign.xl (assignments and compound forms);
  src/lang/parser/parser.xl (4215 lines) into parser.xl (the Parser class, attributes, types),
  expr.xl, stmt.xl and items.xl, whose methods became free functions on `ps: *Parser`. The xlc
  built from the split source and the one built before it compile xlc to the same bytes.
- An overload whose parameter is an interface fits a struct or class argument (or a pointer to
  one) only when the type implements the interface (overload.xl convertible, interface.xl
  implementsInterface), so `use(w: Writer)` next to `use(r: Reader)` picks the Reader one for a
  struct with only `impl Reader`; it was E0404: interface_overloads.test.xl.
- `switch` on a float, a string or a pointer is E0709 at the subject ("cannot `switch` on
  `f64`"), not E0500 "not lowered yet": the reference allows integers, bools and enums
  (function.xl lowerSwitch): diag/switch_subject.xl.
- The statement walk of sema/checks.xl reaches the init and step of a C-style `for`, the
  statement of a `defer`, the bound of a range `for` and the values and bodies of `switch`
  cases (checkStatement): diag/check_nested_statements.xl.
- e2e programs for the self-host fixes that had none (2026-12-04): an array parameter across
  modules and the index of a pointer to an array: array_params.xl; the order of parameter
  drop flags: param_drops.xl; tuple literals: tuple_literals.xl; `<<` and `>>`: shifts.xl; a
  `str` define where `*u8` is wanted and `sizeOf` hidden by a function: str_define.xl;
  `findInherent` over peer modules: peer_methods.xl; `declare` and `export(c)` under their own
  name: c_names.xl; a lowering error in an exe build: run.sh section 2e, lower_error.xl.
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
  test/unit/run.sh and test/e2e/run.sh. CI runs it with --stage1: stage 1 passes the unit and
  e2e tests too, test/selfhost/diff.sh runs stage 1 and stage 3 on every test input, and the
  consensus job of ci.yml compares the digests of every host's objects of the tree (_chain.yml).
  The Windows link passes `/Brepro` to lld-link (src/driver/link.xl), so the time of the link
  is not in the image.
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
  prune; lowering is lazy in hirModule): test/e2e/run.sh section 2e, lower_error.xl.

## Next

1. "Open bugs" as they are found, each fix with a test that fails without it.
2. "Missing checks": the forms a raised code still misses.
3. The xl-std suites (https://github.com/hasirciogluhq/xl-std): controlflow, text and the e2e
   row shared_hook load pass now (see "Done"). What still fails is fixed in xl-std, not here:
   - containers (unit) does not build: std/collections/deque.xl `grow` reads
     `fresh.capacity()` after `self.slots = fresh`, which is E0780 by the reference (rc.12 did
     not report it). With the two lines swapped all 12 tests pass.
   - archive (e2e, macOS): "extract count" fails with every compiler, rc.12 too, when the
     files the test writes carry an extended attribute (com.apple.provenance): bsdtar adds
     AppleDouble `._` entries and std/archive/tar extract counts them. The test can use
     `tar --no-mac-metadata` or COPYFILE_DISABLE=1, or extract can skip `._` entries.
   - diag/entry_order (e2e) builds with `--emit=ir`, which xlc does not have (cli.xl accepts
     exe|obj|header|static|shared); it fails the same way with the compiler before the fixes
     of 2026-12-04. The row needs another `--emit` in xl-std.
4. The first CI run of the new workflows: the xl chain on Windows (cygpath, `.exe` names,
   7-Zip for the xl tool's test/run.sh, lld-link /Brepro) has not run yet.
5. The gaps below, then the codegen gaps.
6. Then the tracks of docs/plan.md: own linker (L), units and the cache (U), compile-time
   functions (C).

## Gaps

From the audit of 2026-11-16 (the deleted memory.md), less what "Open bugs" and "Missing
checks" now hold. Check each in the source before starting.

- The interface method signature check (E0713): src/lower/impls.xl.
- Ownership: E0780 (src/analysis/moves.xl) is reported in some cases; check the rest.
- Across modules: a role registered twice (E0502), W0401, the overload list of an imported
  name.
- Overloads: a byte-array parameter and a string literal.

## Codegen

Every backend lowers every MIR statement, rvalue and terminator kind, and every `__builtin_`
form the stdlib and the reference use is handled. The open gaps are in src/codegen/codegen.md:
- arm32: A32 for armv7 and T32 (Thumb-2) for thumbv7 triples; a symbol of another shared object
  is reached through the GOT (x86-64 too). The register allocator puts the hottest 4-byte
  integer locals in r4-r10; floats, 64-bit and narrow integers stay in memory (slower, not
  wrong). `try` and landing pads are done, in the stdlib unwinder too. An armv7 and a thumbv7
  xlc built against xl-std v1.6.4 each compile xlc in Docker to the same bytes as the host.
- Windows: `--crt` is refused; imported data (`__imp_` slots) is not verified, only functions.
- i686 Windows `syscall` is E0714 by decision (no stable system call numbers there).
- x86 `asm`: a clobber of ah..bh, or of a name that is no register of the mode, is ignored
  with no message (the assembler cannot encode ah..bh yet).
- arm64 `asm`: the assembler has no w-register (32-bit) instruction forms; a `wN` operand
  binds xN (src/codegen/arm64/isel/asm.xl).
- xlc builds for i686 Windows and Linux with std v1.6.4 (test/selfhost/run.sh checks the tree
  for i686 Windows). An i686 Linux xlc ran in Docker and wrote the same object as the host.
- Not verified: argv from the real Windows command line through the stdlib role, `syscall`
  arguments 5 to 8 on Windows, and test/e2e/asm_widths.xl run on Windows (only linked here).
