# Linker

xlc's own linker lives in src/link/ (docs/plan.md, track L). It replaces the external tools of
src/driver/link.xl one output at a time. This document describes what it does today.

## Files

- src/link/bytes.xl: little- and big-endian reads from a file's bytes (a `str`; a read past the
  end gives 0) and appends and patches into an output buffer (a `String`).
- src/link/symbols.xl: the object format of a file (ELF32, ELF64, Mach-O 64, COFF) and the
  global symbols it defines. A symbol counts when a linker could resolve a reference with it:
  global or weak binding with a section, common or absolute. A COFF weak external does not count
  (lld-link loads no archive member for it).
- src/link/archive.xl: the `ar` writer and reader.

## Static archives

`--emit=static` writes the archive itself: driver/link.xl `archive` reads each object, takes its
defined symbols and calls `writeArchive`. No `libtool`, `llvm-ar` or `llvm-lib` is run. The
flavor follows the target OS:
- GNU (Linux, the generic OS): a `/` symbol index (big-endian count and member header offsets,
  then the names), a `//` member for names over 15 bytes (`name/\n`, referenced as `/offset`),
  members at even offsets.
- BSD (macOS): a `#1/20` member named `__.SYMDEF SORTED` with the ranlib array (string offset,
  member header offset) sorted by name; each member name follows its `#1/len` header, padded so
  the object starts 8-byte aligned; the member size includes the padding to 8 bytes.
- COFF (Windows): the first linker member as GNU's index, the second linker member
  (little-endian member offsets, symbol count, 1-based member index per symbol, names sorted),
  then `//` with NUL-terminated names.

Every header has date 0, uid 0, gid 0 and mode 644, so the same objects give the same bytes.

`readArchive` lists the members of an archive in any of the three flavors, without the index and
long-name members; the linker will read each member's own symbol table.

## Tests

- test/unit/link_archive.test.xl: the layout of each flavor, the index offsets, the round trip
  through the reader and the defined symbols of a hand-built ELF64 object.
- Checked by hand: a C program linked by `cc` against an xlc static library on macOS; `ld.lld`
  pulls a member out of the GNU archive for x86-64, i686, arm64 and armv7; `lld-link` does the
  same with the `.lib` for x64 and arm64; `llvm-nm --print-armap` reads every flavor.
