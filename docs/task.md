# Task

Open work, in order. The goal, the later tracks and the rules are in docs/plan.md. Finished
work leaves this file; git history keeps it.

## Open bugs

Wrong code, a crash, or a form the language reference describes that is refused. None is
known. Each fix comes with a test that fails without it.

Known limit: the lent `switch` check sees a change of the place only in the arm's own code. A
write through another pointer to the same place, or in a called function (`reset(p)`), is not
seen. That needs an alias analysis; taking every call with `p` or `self` as a change would
refuse `self.method()` in the arms of the stdlib.

## Missing checks

No form a raised code misses is known. E0740 to E0746 (manifest, lock, packages, native files)
are the `xl` tool's checks, not xlc's: their entries in src/util/diagnostics.xl go when nothing
in xlc names them.

## Tracks

The tracks of docs/plan.md; only the open parts:
- U, units (docs/units.md): the interface sections (the importer still checks the unit's
  modules; `hello.xl` with the std unit spends 0.13 s of 0.20 s in the front end), MIR
  sections, fingerprints per item.
- L, linker (docs/linker.md): the system tools stay for `--crt`, `--link-arg`, and `@library`
  imports on Linux and on macOS beyond libSystem.
- C, compile-time calls (src/interp): std `String` and `Vec` at compile time (needs xl-std to
  allocate through the registered `alloc`/`free`), MIR read from a unit, the result cache.
- MIR optimizations.

## Codegen

The open gaps; details in src/codegen/codegen.md:
- arm32: floats, 64-bit and narrow integer locals stay in memory (slower, not wrong).
- Windows: `--crt` (static MSVC CRT, programs only) and imported data (`__imp_` slots,
  test/e2e/win_data.xl) are checked by linking only; nothing of them ran on Windows yet, and
  the i686 CRT is not linked here. A global initializer holding the address of a declared
  global is a plain ADDR64/DIR32 against it, which a DLL's data cannot satisfy.
- Not verified: argv from the real Windows command line through the stdlib role, `syscall`
  arguments 5 to 8 on Windows, and test/e2e/asm_widths.xl run on Windows (only linked here).

## Cleanup

Any time, in commits of their own.
- Comments that name deleted files: include/ (src/lang/preprocess/preprocess.xl,
  src/lang/macro/expand.xl, src/cli/console.xl, src/util/diagnostics.xl, src/util/source.xl,
  src/sema/types.xl) and docs-notes/ (src/lower/builtins.xl, src/lower/iterate.xl).
- "twin of X.cpp" headers and "C++ pass" remarks in about 50 files. src/lower/call.xl shows
  "call it through the C++ pass" to the user as a hint.
- The header comment of src/lang/compiler.xl names only the lexer, the preprocessor and the
  macro expander; the file imports much more.
- COMPILER-TAGS.md explains the tags with C++ examples.
- src/codegen/codegen.md belongs in docs/ (CLAUDE.md); move it and the comments that name it.
- .gitignore keeps `/.xmake/`, `compile_commands.json` and `/builtNewXlc`.
- The e2e programs that check a result the same on every OS and CPU move to test/unit.
