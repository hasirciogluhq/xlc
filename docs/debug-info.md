# Debug information

What `-g` writes, where the code lives, how it is tested and what is missing. The steps still to do
are in docs/plan.md (steps 7 to 9).

## What `-g` gives

| Target | Object file | Linked output |
|---|---|---|
| macOS (arm64, x86-64) | DWARF 5 line information | `<output>.dSYM` next to the output |
| Linux and the generic OS (x86-64, i686, arm64, arm32) | DWARF 5 line information | the same sections in the output |
| Windows | nothing | nothing |

- A debugger finds a line, stops at it, steps by line and names the function, file and line of each
  xlang frame. It does not show variables.
- Without `-g` no debug section is written, and the linkers drop those of the inputs.

## From source to output

1. Each selector records the source position of the code it emits in `ObjectFile.pos`
   (src/codegen/common/positions.xl). `--dump-mir=positions` prints the table.
2. src/codegen/common/dwarf.xl turns the table into the bytes of five sections: `.debug_info`,
   `.debug_abbrev`, `.debug_line`, `.debug_rnglists`, `.debug_aranges`. It knows no object format:
   it returns the bytes and the fields that need a relocation.
3. src/codegen/native/debug.xl `addDebug` adds them to the object as sections and relocations. It
   does nothing for COFF.
4. The object writers name the sections: `.debug_*` in ELF, `__DWARF,__debug_*` in Mach-O.
5. The linker joins and relocates them (below).

Choices:

- Strings are inline, so there is no `.debug_str`.
- The language is C11: a debugger drops the functions of a language it does not know.
- A function with no source position (compiler glue) is left out.
- A local label `xl$debug_*` starts each section. Offsets between sections are relocations against
  these labels, so the parts of several objects can be joined.

## macOS: the `.dSYM` bundle

- xlc deletes its intermediate objects, so its own linker writes the bundle; `dsymutil` is not used.
- src/link/macho.xl `debugFile` makes an MH_DSYM file with the UUID, segments and defined symbols of
  the image and the relocated debug sections. The debugger matches it to the output by UUID.
- src/driver/link_macho.xl `writeBundle` writes `Contents/Info.plist` and
  `Contents/Resources/DWARF/<name>`.
- The debug sections of clang's objects are left out: the offsets between them have no
  relocations, so they cannot be joined.
- A build without `-g` leaves an old bundle in place. Its UUID no longer matches.

## Linux: sections in the output

- src/link/elf.xl keeps the `.debug_*` sections of every input, a C object's too, when
  `ElfLinker.debug` is set. The driver sets it under `-g`.
- They come after the loaded contents, at address 0, and are not loaded. They need no GOT slot, stub
  or dynamic relocation, also in a shared library.
- A file with a compressed debug section gives none of its debug sections.
- In an arm object the address of code in debug information goes against the mapping symbol of the
  section, with the offset as addend (src/codegen/elf/index.xl `codeAddress`). A function symbol
  would set bit 0 of a T32 address, and a line table has no such bit.

## Tests

- test/unit/dwarf_line.test.xl runs the line program again and compares it with the positions.
- test/unit/link_elf.test.xl, "debug sections": joining, relocation, a shared library, T32.
- `bun tools/harness/main.ts e2e <xlc> debug_lines` (cases/debug.ts, test/e2e/debug_lines.xl):
  - macOS: `dwarfdump --verify`, equal UUIDs, and lldb finds a line in each of two modules; native,
    `--incremental` and x86-64.
  - Linux: gdb stops at both lines and names the caller. CI installs gdb
    (.github/actions/setup).
- By hand: `llvm-dwarfdump --verify FILE`.

## Not done

- Objects taken from a unit (`--unit`), and the root object of a program that reads one, have no
  debug sections: src/codegen/obj/store.xl and reach.xl do not carry the position table, and
  src/unit/build.xl does not call `addDebug`.
- Inlined calls: the position table has them (`Pos.scope`), the DWARF does not.
- Call frame information (`.debug_frame` or `.eh_frame`).
- Variables, parameters and types.
- `-g0`, `-g1` and `-g2`: only `-g` is parsed.
- Windows: CodeView and PDB.
