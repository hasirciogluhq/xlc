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
- U, units (docs/units.md): a smaller AST section.
- L, linker (docs/linker.md): the system tools stay for `--crt`, for `--link-arg` options the
  own linkers do not take (all but `-L` and `-Wl,-rpath,`), and for an i386 shared library that
  imports from a shared object.
- MIR optimizations.

## Codegen

The open gaps; details in docs/codegen.md:
- arm32: floats, 64-bit and narrow integer locals stay in memory (slower, not wrong).
- Windows: `--crt` (static MSVC CRT, programs only) and imported data (`__imp_` slots,
  test/e2e/win_data.xl) are checked by linking only; nothing of them ran on Windows yet, and
  the i686 CRT is not linked here. A global initializer holding the address of a declared
  global is a plain ADDR64/DIR32 against it, which a DLL's data cannot satisfy.
- Not verified: argv from the real Windows command line through the stdlib role, `syscall`
  arguments 5 to 8 on Windows, and test/e2e/asm_widths.xl run on Windows (only linked here).

## Cleanup

Any time, in commits of their own.
- src/hir/flatten.xl and `xlcMirBuildSession` (src/mir/builder/module.xl) read a C++
  `hir::Module` through libc++ layouts. Nothing calls them; src/lang/compiler.xl only imports
  the function. Remove both.
