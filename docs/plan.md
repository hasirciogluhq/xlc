# Plan

Optimization levels, debug info and panic backtraces. Decided with the user on 2026-12-11. The
steps are in the order they are built; each step lands with the tests that fail without it and
keeps the self-host fixpoint (docs/harness.md).

Until the stable v1 release xlc keeps no backward compatibility: its options change as this plan
needs, and the `xl` tool (xlang repository) is changed to fit.

## Decisions

- Optimization levels: `-O0`, `-O1`, `-O2`, `-O3`. The default is `-O0`. No size level.
- Debug info in the standard format of each target, no format of our own:
  - Linux and the other ELF targets: DWARF 5, in the output file.
  - macOS: DWARF 5 in a `<output>.dSYM` bundle next to the output, which the output's LC_UUID
    names. xlc deletes its intermediate objects, so the bundle is written by xlc's own linker,
    not by `dsymutil`.
  - Windows: CodeView, in a `<output>.pdb` next to the output; the PE debug directory names it
    (RSDS record: GUID, age, path).
- Debug levels: `-g0` none (the default), `-g1` line tables only (file, line and column of each
  instruction, the functions and their ranges), `-g2` full (`-g1` plus variables, parameters and
  types). `-g` is `-g2`.
- Panic backtraces on every target and at every level, independent of `-g`: xlc emits a compact
  run-time table (function ranges, names, file and line deltas) and the stdlib prints the stack
  from it, as Go does with its pclntab. The table is a language-level contract (a builtin, like
  `__builtin_unwindPads`); the compiler knows no stdlib type. `--backtrace=off` leaves the table
  out.
- `xl` profiles (xlang repository, not this one):
  - `dev` (default for `build`, `run`, `test`): `-O0 -g2`.
  - `release` (`--release`, the same as `--profile release`): `-O3 -g0`.
  - `xlang.toml` may set `[profile.dev]`, `[profile.release]` and named profiles
    (`[profile.NAME]` with `inherits = "release"` or `"dev"`), each with `opt = 0..3` and
    `debug = 0..2`; `--profile NAME` picks one.
  - xl passes `-O<n> -g<n>` and takes the debug file (`.dSYM`, `.pdb`) along with the output.

## Steps

### 1. Optimization levels

- One table maps a level to its MIR pass list (src/mir/opt/index.xl): `-O0` only what code
  generation needs; `-O1` the per-body passes; `-O2` the current pipeline (SROA, inliner,
  second round, GVN); `-O3` a larger inline budget, loop passes (src/mir/opt/loops.xl: LICM,
  strength reduction, unrolling of small constant-trip loops) and bounds-check elimination
  (src/mir/opt/bce.xl) at full strength.
- The backend reads the level: at `-O0` every local keeps its frame slot (what `-g2` needs to
  name a variable's place) and the register allocator is skipped.
- A level outside 0..3 is an error.
- The default becomes `-O0`. The harness builds the compiler at `-O3`; bench and the self-host
  chain name their level.
- Tests: MIR tests per level (test/unit, `--dump-mir`); the self-host fixpoint at `-O0` and
  `-O3`; the e2e suite at its default.

### 2. Source positions in the machine code

- The HIR span of each statement and expression is carried through MIR into the selectors of
  every backend, so each emitted instruction knows its file, line and column.
- Each object gets one position table per function (code offset to position), the input of
  steps 3, 4 and 6. Inlined code keeps the position of its source and records the call site.
- Tests: unit tests read the table back for small programs at `-O0` and `-O2`.

### 3. Panic backtraces

- xlc writes the run-time table of step 2 into a read-only section of the output and exposes it
  through builtins. The linkers keep it; the table holds code offsets, so it is position
  independent.
- The stdlib (xl-std repository) walks the frame-pointer chain its unwinder already walks and
  prints one line per frame: function, file:line. Frames outside xlang code print their
  address.
- Tests: an e2e program panics three calls deep and checks the printed frames on each OS.

### 4. DWARF line tables (`-g1`) for ELF and Mach-O

- Sections: `.debug_info` (compile unit, one subprogram per function), `.debug_abbrev`,
  `.debug_line` (version 5), `.debug_str`, `.debug_line_str`, `.debug_aranges`; `.debug_frame`
  or `.eh_frame` call frame information for every function.
- ELF linker: keeps and relocates the debug sections. Mach-O linker: writes LC_UUID and the
  `.dSYM` bundle.
- Tests: on the Mac, `lldb` sets a breakpoint at file:line, steps and prints a backtrace with
  lines; `llvm-dwarfdump --verify` passes. CI runs the same with `gdb` on Linux.

### 5. DWARF variables and types (`-g2`)

- Types: integers, floats, bool, pointers, arrays, slices, strings, structs, classes, enums,
  tagged unions, function pointers, generic instances under their instance names.
- Variables and parameters with their frame slots at `-O0`; lexical blocks for scopes.
- Tests: `lldb` prints locals and struct fields at a breakpoint (`frame variable`).

### 6. CodeView and PDB (`-g1`, then `-g2`)

- Objects: `.debug$S` (symbols S_GPROC32, S_FRAMEPROC, C13 line blocks, the file checksum table)
  and `.debug$T` (type records).
- PE linker: merges the type records, writes the PDB (MSF container; the PDB, TPI, IPI and DBI
  streams; the module streams; the global and public symbol streams with their hash tables)
  and the debug directory.
- Tests: `llvm-pdbutil` reads the PDB back (unit test on any OS); CI on Windows runs `cdb` to
  break at file:line and print locals.

### 7. Variables in optimized code

- `-g2` at `-O1`..`-O3`: location lists for values that move between registers and slots, and
  "optimized out" for values that no longer exist. Inlined frames as inlined subroutines
  (DWARF) and inlinee lines (CodeView).

## xl side

xl gets its profiles after step 1 (opt only), debug levels after step 4, and the `.pdb` after
step 6. Those changes live in the xlang repository.
