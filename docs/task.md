# Task

Open work, in order. The goal and the tracks are in docs/plan.md. Finished work leaves this
file; git history keeps it.

## Open bugs

None is known. Each fix comes with a test that fails without it.

Known limit: the lent `switch` check sees a change of the place only in the arm's own code. A
write through another pointer to the same place, or in a called function (`reset(p)`), is not
seen. That needs an alias analysis; taking every call with `p` or `self` as a change would
refuse `self.method()` in the arms of the stdlib.

## Tracks

- U, units (docs/units.md): a smaller AST section. The arenas are stored raw; the std unit is
  23 MB.
- L, linker (docs/linker.md): the system tools stay for `--crt`, for the `--link-arg` options
  the own linkers do not take (all but `-L` and `-Wl,-rpath,`), and for an i386 shared library
  that imports from a shared object. src/driver/link.xl goes when none is left.
- MIR optimizations: not started.

## Codegen

Details in docs/codegen.md:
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
- E0740 to E0746 (manifest, lock, packages, native files) are checks of the `xl` tool. Nothing
  in xlc raises them; remove their entries from src/util/diagnostics.xl.
