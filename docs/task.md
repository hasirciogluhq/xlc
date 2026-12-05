# Task

Open work, in order. The goal and the tracks are in docs/plan.md. Finished work leaves this
file; git history keeps it.

## Tracks

- L, linker (docs/linker.md): the system tools stay for `--crt`, for the `--link-arg` options
  the own linkers do not take (all but `-L` and `-Wl,-rpath,`), and for an i386 shared library
  that imports from a shared object. src/driver/link.xl goes when none is left.
- MIR optimizations: not started.

## Cleanup

Any time, in commits of their own.
- src/hir/flatten.xl and `xlcMirBuildSession` (src/mir/builder/module.xl) read a C++
  `hir::Module` through libc++ layouts. Nothing calls them; src/lang/compiler.xl only imports
  the function. Remove both.
- E0740 to E0746 (manifest, lock, packages, native files) are checks of the `xl` tool. Nothing
  in xlc raises them; remove their entries from src/util/diagnostics.xl.
