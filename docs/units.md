# Units

A unit is a compiled package in one file (docs/plan.md, track U). This document describes what
xlc does with units today. The `xl` tool decides when a unit is stale and keeps the units in its
cache; xlc only writes and reads the files it is given.

## Commands

- `xlc --emit=unit NAME --module-root NAME=DIR [flags] [-o NAME.xlu]` writes the unit of the
  module root NAME: the module `NAME` and everything it imports below DIR. The flags (`-D`,
  `--target`, `--safety`, ...) must be the ones the programs that read the unit are built with.
- `xlc main.xl --unit NAME=PATH [--module-root NAME=DIR] ...` builds a program that reads the
  modules of NAME from the unit. A module of NAME the unit does not hold is read from DIR when
  `--module-root NAME=DIR` is given too; its relative imports reach the unit's copies, so no
  module is loaded twice. `--unit` may be repeated, one per module root.

## Contents

The container is src/unit/format.xl: the magic `XLU1`, a format version, and named sections.
- `meta`: `key=value` lines: `compiler` (the hash of the xlc executable that wrote it), `target`,
  `config` (the build configuration key, the same key the incremental build uses), `root` (NAME)
  and `aliases` (other module root names with the same directory, such as the long name of the
  stdlib; a module found through any of them has one key, the longest name, and the importer
  keys it the same way).
- `src:PATH`: the source text of each module, PATH relative to DIR.
- `obj:KEY`: the native object of each module with code: its own functions and globals, as the
  incremental build generates them. Generic instances and drop glue are not in it: the program
  makes them in its own object, so no symbol is defined twice.

A unit whose compiler, target or configuration differs from the compilation is refused with a
message that says which one.

## What the program skips

The program still parses, checks and lowers the unit's modules: generic instances are made from
their bodies, and the prune walks them. It builds no MIR for their functions, runs no flow
analysis on them and generates no code for them; their objects come from the unit. The rest of
the program goes into one object (the root's), and the objects of the unit's modules it loaded
are linked with it. The objects are scratch files next to the output, removed after the link.

Measured on macOS arm64 with std v1.6.4: `hello.xl` with `--import std` builds in 1.0 s instead
of 2.0 s; xlc itself in 12.9 s instead of 13.5 s. An xlc built with the std unit compiles xlc to
the same object as one built without it.

## Not yet

- The interface and template sections of the plan: the importer still needs the source text and
  parses it, and the lowering of the unit's bodies still runs (it makes the generic instances).
- MIR sections for `@inline` and compile-time functions (track C).
- Per-item fingerprints and `--previous`.
