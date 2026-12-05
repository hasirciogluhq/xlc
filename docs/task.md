# Task

Open work, in order. The goal and the tracks are in docs/plan.md. Finished work leaves this
file; git history keeps it.

## Tracks

- U, units (docs/units.md): a smaller AST section. The arenas are stored raw; the std unit is
  23 MB.
- L, linker (docs/linker.md): the system tools stay for `--crt`, for the `--link-arg` options
  the own linkers do not take (all but `-L` and `-Wl,-rpath,`), and for an i386 shared library
  that imports from a shared object. src/driver/link.xl goes when none is left.
- MIR optimizations: not started.

## Codegen

Details in docs/codegen.md:
- Windows: `--crt` (static MSVC CRT, programs only) is checked by linking only; it has not run
  on Windows yet (the CI runners have no XLC_WIN_CRT or LIB), and the i686 CRT is not linked
  here.
- Not verified: argv from the real Windows command line through the stdlib role, `syscall`
  arguments 5 to 8 on Windows, and test/e2e/asm_widths.xl run on Windows (only linked here).

## Cleanup

Any time, in commits of their own.
- src/hir/flatten.xl and `xlcMirBuildSession` (src/mir/builder/module.xl) read a C++
  `hir::Module` through libc++ layouts. Nothing calls them; src/lang/compiler.xl only imports
  the function. Remove both.
- E0740 to E0746 (manifest, lock, packages, native files) are checks of the `xl` tool. Nothing
  in xlc raises them; remove their entries from src/util/diagnostics.xl.
