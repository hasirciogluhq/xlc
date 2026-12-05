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
- src/link/reloc.xl: the ELF relocation math per machine (the field each type writes, the
  implicit addend of a REL entry), pure functions over one field.
- src/link/elf.xl: the ELF linker of static programs and shared libraries (`ElfLinker`:
  `addFile` per input, then `link`).
- src/link/macho.xl: the Mach-O linker (`MachoLinker`: `addFile` per input, then `link`).
- src/link/pe.xl: the PE/COFF linker (`PeLinker`: `setOutput`, `addImport` per imported
  function, `addFile` per object or import library, then `link`; `importLibrary` after a DLL).

## Static archives

`--emit=static` writes the archive itself, of the compiled object and the prebuilt objects given
after the root (an archive among them is refused): driver/link.xl `archive` reads each object, takes its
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

A long name is stored once in `//`; members with the same name share its offset.

Every header has date 0, uid 0, gid 0 and mode 644, so the same objects give the same bytes.

`readArchive` lists the members of an archive in any of the three flavors, without the index and
long-name members; the linker will read each member's own symbol table.

## ELF static executables and shared libraries

`--emit=exe` for Linux and the generic OS links a static program with `ElfLinker` (driver/link.xl
`linkElfOwn`) for x86-64, i386, aarch64 and arm (A32 and T32); `--emit=shared` links a shared
library with it too. `ld.lld` is still run for `--crt` and for `--link-arg` options other than
`-LDIR` and `-Wl,-rpath,DIR` (written for the system linker). There is no other switch back to
`ld.lld`.

- Libraries: an `@library` library is searched in the `-L` directories, as `ld.lld` searches
  them (it has no directories of its own). A program links static, so only `libNAME.a` counts;
  its members are read like any archive's. A shared library takes `libNAME.so` before
  `libNAME.a` per directory: the shared object's DT_SONAME (else its file name) becomes a
  DT_NEEDED and the imports that name the library stay undefined (see "Shared library"). A
  library found nowhere is an error. `-Wl,-rpath,DIR` adds DT_RUNPATH to a shared library.

- Input: ELF relocatable objects (ours and prebuilt ones, REL or RELA) and `ar` archives of them.
  An archive member is read when it defines a symbol that is referenced, not only weakly, and still
  undefined; the loop runs until nothing more is read, so archive order does not matter.
- Resolution: one definition per global name. A strong definition wins over weak ones; two strong
  ones are an error; a common symbol takes the largest size and goes to `.bss` when nothing
  defines the name. A COMDAT group is kept once per signature. An undefined weak symbol is 0.
  A strong undefined symbol is an error, naming up to 20 of them.
- Output sections: input sections with SHF_ALLOC merge by name prefix (`.text.*` into `.text`,
  `.rodata.*`, `.data.rel.ro.*`, `.data.*`, `.bss.*`, the init, fini and preinit arrays,
  `.ARM.exidx`, `.gcc_except_table`, `.eh_frame`); every other name, like `xl_hooks`, stays. Input
  order is kept inside a section. Merged string sections are copied whole, not merged.
- Layout: the ELF header and program headers at the base address (x86-64 and aarch64 0x400000,
  i386 0x8048000, arm 0x10000), then code, then read-only data, in one R+X PT_LOAD. Then the
  writable sections, `.got` and `.bss` in an R+W PT_LOAD on a new page (4 KiB on x86, 64 KiB on
  Arm), its file offset congruent to its address. PT_GNU_STACK makes the stack non-executable; arm
  adds PT_ARM_EXIDX when the objects have unwind tables. x86 code is padded with `int3`.
- GOT: one slot per target of a GOT relocation, holding the target's address (static: no dynamic
  relocation). `_GLOBAL_OFFSET_TABLE_` is the start of `.got`.
- Linker symbols, defined when referenced and not defined by an object: `__start_X` and
  `__stop_X` for every output section X whose name is a C identifier (the hook table
  `xl_hooks`), `__ehdr_start`, `__executable_start`, `_etext`, `_edata`, `__bss_start`, `_end`,
  `__exidx_start`/`__exidx_end`, the array bounds, and the empty IRELATIVE bounds
  (`__rela_iplt_start` ...) that static C libraries read.
- Relocations (reloc.xl): x86-64 64, PC32, PLT32, GOTPCREL(X), REX_GOTPCRELX, 32, 32S, PC64,
  GOT32, GOTPC32; i386 32, PC32, PLT32, GOT32(X), GOTOFF, GOTPC; aarch64 ABS64/32, PREL64/32,
  ADR_PREL_PG_HI21, ADR_PREL_LO21, ADD_ABS_LO12_NC, LDST8..128_ABS_LO12_NC, ADR_GOT_PAGE,
  LD64_GOT_LO12_NC, JUMP26, CALL26, CONDBR19, TSTBR14, LD_PREL_LO19, MOVW_UABS_G0..G3; arm ABS32,
  REL32, TARGET1/2, PREL31, CALL, JUMP24, PC24, the A32 and T32 MOVW/MOVT (absolute and
  pc-relative), THM_CALL, THM_JUMP24, GOT_PREL, GOT_BREL, V4BX. A call between Arm and Thumb code
  becomes `blx`; a plain branch between them would need a veneer and is an error, as is a branch
  out of range. Relaxations are not done (a GOT access stays a GOT access).
- Shared library (`shared`): what `ld.lld -shared -Bsymbolic` makes of our objects. ET_DYN at
  base 0. The library's own symbols bind inside it: RELATIVE relocations (R_X86_64_RELATIVE,
  R_386_RELATIVE, R_AARCH64_RELATIVE, R_ARM_RELATIVE), one per absolute pointer-sized field and
  one per GOT slot. RELA on x86-64 and
  aarch64, REL on i386 and arm. A narrower absolute field (a 32-bit address on x86-64) and an
  absolute pointer into a read-only section are refused, as text relocations. `.dynsym`,
  `.dynstr`, `.hash` and the relocations go after the read-only data in the R+X segment;
  `.dynamic` is the last writable section, in PT_DYNAMIC. Exported: every defined global or weak
  symbol of default visibility. DT_INIT and DT_FINI name `_xl_initAll` and `_xl_finiAll` (the
  driver sets them), DT_SONAME is the file name, DT_FLAGS is DF_SYMBOLIC. An undefined strong
  symbol is an error, as in a program, unless an `@library` import names a shared object's
  library: then it is an import. The imports follow the exports in `.dynsym` (undefined, global,
  weak when every reference is weak). A GOT slot of an import is bound by GLOB_DAT, a
  pointer-sized field by the absolute relocation (R_X86_64_64, R_AARCH64_ABS64, R_ARM_ABS32)
  against it; a call or branch goes through a stub in `.plt` that jumps through the import's
  GOT slot (x86-64 `jmp *slot(%rip)`, aarch64 `adrp`/`ldr`/`br x17`, arm a pc-relative `ldr pc`
  in Arm code, i386 `call 1f; 1: pop %ecx; jmp *(slot - 1b)(%ecx)`, which needs no GOT pointer
  in `%ebx` and uses `%ecx`, a scratch register at a C call). Binding is eager: no PLT0, no lazy
  JUMP_SLOT. Any other reference to an import is refused; the i686 code reaches data
  pc-relative, so it can only call an import or hold its address in writable data.
- Not done: a dynamically linked program, thread-local sections (refused), string merging,
  section garbage collection, veneers (a Thumb tail call to an Arm stub is an error).
- Output: `.symtab` with the global symbols and the section headers come after the contents. The
  same inputs give the same bytes.

## Mach-O executables and dylibs

`--emit=exe` and `--emit=shared` for macOS link with `MachoLinker` (driver/link.xl
`linkMachoOwn`) for arm64 and x86-64. `cc` is still run for `--crt` and for `--link-arg` options
other than `-LDIR` and `-Wl,-rpath,DIR`, which the own linker takes.

- Libraries: an `@library` library that is not part of libSystem (`System`, `c`, `m`, `pthread`
  and `dl` are) is searched as `cc` searches it: in the `-L` directories, then LIBRARY_PATH, the
  SDK's usr/lib (SDKROOT, else the command line tools' or Xcode's SDK) and /usr/local/lib; per
  directory `libNAME.tbd`, `libNAME.dylib`, then `libNAME.a`. A text stub or a dylib (also a
  universal one) gives its install name and versions: the output loads it (LC_LOAD_DYLIB, ordinal
  2 on) and the imports the library names bind to it. An archive is linked in. A library found
  nowhere is an error. `-Wl,-rpath,DIR` adds an LC_RPATH.

- Input: 64-bit Mach-O objects (ours and prebuilt ones) and `ar` archives of them, read as the
  ELF linker reads them. Debug sections, `__eh_frame` and `__compact_unwind` are dropped (xlang
  code unwinds with its own tables); thread-local sections are refused.
- Resolution: one definition per external name; a strong one wins over `N_WEAK_DEF` ones, two
  strong ones are an error, a common symbol goes to `__DATA,__common`. The linker defines
  `__mh_execute_header` and `___dso_handle` (the image's header) and `section$start$SEG$SECT`
  and `section$end$SEG$SECT` (the hook table's bounds). An undefined name an `@library` import
  binds comes from that library's dylib; every other one from /usr/lib/libSystem.B.dylib. A name
  the dylib does not export is found missing by dyld when the program starts, not by the linker.
- Layout: a position-independent executable (MH_PIE) at 0x100000000: `__PAGEZERO` (4 GiB, no
  access), `__TEXT` (the header and load commands, `__text`, `__stubs`, the other read-only
  sections), `__DATA` (`__got`, the writable sections, the zero-filled ones last) and
  `__LINKEDIT`, each on a page (16 KiB for arm64, 4 KiB for x86-64). Input order is kept inside a
  section; `__cstring` is copied whole, not merged.
- Imports: a call (ARM64_RELOC_BRANCH26, X86_64_RELOC_BRANCH) of an imported function goes
  through a stub (arm64 `adrp`/`ldr`/`br x16`, x86-64 `jmp *slot(%rip)`) and the function's
  `__got` slot; every target of a GOT relocation gets a slot. GOT accesses are not relaxed.
- Fixups: every `__got` slot and every 8-byte pointer of `__DATA` is a chained fixup
  (LC_DYLD_CHAINED_FIXUPS, DYLD_CHAINED_PTR_64_OFFSET, DYLD_CHAINED_IMPORT): a rebase to the
  target's offset from the header, or a bind to an import with an addend under 256. A pointer
  outside `__DATA` (a text relocation) and a 4-byte absolute address are errors.
- Relocations: arm64 UNSIGNED, SUBTRACTOR, BRANCH26, PAGE21, PAGEOFF12 (scaled by the load or
  store size the instruction encodes), GOT_LOAD_PAGE21, GOT_LOAD_PAGEOFF12, ADDEND; x86-64
  UNSIGNED, SIGNED (and SIGNED_1/2/4), BRANCH, GOT_LOAD, GOT, SUBTRACTOR. A section-relative
  (non-extern) entry is read for UNSIGNED, SUBTRACTOR pairs and the x86-64 pc-relative types
  (SIGNED, SIGNED_1/2/4, BRANCH: the field is the target's distance in the object from the end
  of the instruction, as clang writes for local data); scattered entries are refused.
- Load commands: the four segments, LC_DYLD_CHAINED_FIXUPS, LC_DYLD_EXPORTS_TRIE (only
  `__mh_execute_header`), LC_SYMTAB and LC_DYSYMTAB (the named local symbols, the defined
  externals, the imports with library ordinal 1), LC_LOAD_DYLINKER, LC_UUID (from FNV-1a hashes
  of the file), LC_BUILD_VERSION (macOS 12.0), LC_MAIN (`_main`), LC_LOAD_DYLIB (libSystem) and
  LC_CODE_SIGNATURE.
- Signature: ad-hoc and linker-signed, as ld64 writes it: a SuperBlob with one CodeDirectory
  (version 0x20400, SHA-256 hashes of each 4 KiB page up to the signature, the identifier is
  the output's file name, the exec segment is `__TEXT` of the main binary). arm64 macOS runs no
  unsigned binary; `codesign -v` accepts the result.
- A dylib (`--emit=shared`, MH_DYLIB): based at 0, no `__PAGEZERO`, no LC_MAIN and no
  dylinker; LC_ID_DYLIB names it by the output path as given (what `ld64` does); the export trie
  holds every defined external that is not a private external (N_PEXT); `__DATA,__mod_init_func`
  holds a pointer to `_xl_dylibInit` (arm64/isel/data.xl), which dyld runs when it loads the
  dylib (the `-init` of `ld64`), and the signature's exec segment is not the main binary's.
- The same inputs give the same bytes.

## PE executables and DLLs

`--emit=exe` and `--emit=shared` for Windows link with `PeLinker` (driver/link.xl `linkPeOwn`)
for x86-64 (PE32+), i686 (PE32) and arm64 (PE32+). It writes the import tables itself, so no
import library and no `llvm-dlltool` is needed, and it writes a DLL's own import library.
`lld-link` is still run only for `--crt` (the CRT's libraries are found through LIB) and for
`--link-arg` options.

- Input: COFF objects (ours and prebuilt ones) and `ar` archives (static libraries and import
  libraries, mixed members allowed). An object member is read when it defines a name that is
  still undefined and not satisfied by a weak external's alias, or the X of an `__imp_X` no
  import names; the loop runs until nothing more is read, so archive order does not matter.
  Sections with
  IMAGE_SCN_LNK_REMOVE or IMAGE_SCN_LNK_INFO and the `.debug*` and `.llvm*` sections are
  dropped; thread-local sections are refused; a section with IMAGE_SCN_LNK_NRELOC_OVFL has its
  relocation count in the first relocation entry. Of `.drectve` only `/EXPORT:sym` and
  `/EXPORT:sym,DATA` are read (what codegen/coff writes); other export forms are refused, other
  options ignored. A short import member of an archive declares one import, by the name its
  name type gives (NAME, NOPREFIX, UNDECORATE, NAME_EXPORTAS; by ordinal is refused); its `.idata$`
  objects are not read, the linker writes the tables.
- Resolution: one definition per external name; two strong ones are an error. A COMDAT section
  is kept once per leader name; an associative one (selection 5) is kept with its leader. A weak
  external (storage class 105) takes its alias when nothing defines the name. A common symbol
  takes the largest size and goes to the zero-filled end of `.data`.
- Imports: kernel32 `ExitProcess` (the object's `mainCRTStartup` ends with it), every
  `@library` function, from `<library>.dll` with the library name in lowercase, and the imports
  of the import libraries among the inputs. Every other undefined name is an error. A call of
  an import goes to a thunk at the end of `.text` that jumps through its address slot (x86-64 `jmp [rip+slot]`, i686 `jmp [slot]` with a base
  relocation, arm64 `adrp`/`ldr`/`br x16`); `__imp_X` is the slot itself. `__imp_X` of a name
  the image defines is a slot in `.rdata` holding its address (a GOT access of the object).
- Exports: the `/EXPORT` symbols of all objects, each defined (a weak external through its
  alias), sorted by export name (an i386 `_name` exports as `name`), ordinals 1.. in that order.
  The export directory, the image's file name, the address, name pointer and ordinal tables and
  the names follow the import area in `.rdata`, packed as lld-link lays them out. A program has
  one too when its objects name exports (lld-link does the same).
- Layout: the headers (DOS header with e_lfanew 0x40, the PE header, the optional header with
  16 data directories), then `.text`, `.rdata` (with `.xdata`, the import directory, the lookup
  and address tables, the hint/name entries and DLL names, the export area), `.data`
  (zero-filled data last), `.pdata` and `.reloc`, each on a 4 KiB page, the file aligned to 512
  bytes. The image base is lld-link's default: 0x140000000 for a program (0x400000 for i686),
  0x180000000 for a DLL (0x10000000 for i686). Input sections merge by the name before `$` and sort by the
  full name, so `.rdata$xlhka` .. `$xlhkz` (the hook table) come in order across objects. x86
  code is padded with `int3`.
- Relocations: x86-64 ADDR64, ADDR32, ADDR32NB, REL32 (and REL32_1..5), SECTION, SECREL; i386
  DIR32, DIR32NB, REL32, SECTION, SECREL; arm64 ADDR64, ADDR32, ADDR32NB, REL32, BRANCH26, BRANCH19,
  BRANCH14, PAGEBASE_REL21, REL21, PAGEOFFSET_12A, PAGEOFFSET_12L, SECTION, SECREL. Every
  absolute address gets a base relocation (DIR64, or HIGHLOW for i386), one block per page.
- Header fields: subsystem console, DYNAMIC_BASE, NX_COMPAT and TERMINAL_SERVER_AWARE
  (HIGH_ENTROPY_VA too for PE32+), 8 MiB of stack reserved and committed (the code has no stack
  probes), OS version 6.0 (6.2 for arm64). A DLL adds IMAGE_FILE_DLL, has subsystem GUI and no
  TERMINAL_SERVER_AWARE (what lld-link writes without `/subsystem`); its entry is
  `_DllMainCRTStartup`. The time stamp is a hash of the image, as `lld-link /Brepro` writes it.
- Import library of a DLL (`importLibrary`, written by the driver as `out.lib`): a COFF archive
  whose members all carry the DLL's file name: the import descriptor object (`.idata$2` with
  three ADDR32NB/DIR32NB relocations, `.idata$6` with the name, `__IMPORT_DESCRIPTOR_<dll>`), the
  null import descriptor (`.idata$3`), the null thunk (`.idata$5` and `.idata$4`,
  `\x7f<dll>_NULL_THUNK_DATA`), then one short import member per export (code or data, name type
  NAME, or NOPREFIX for i386) defining `__imp_<sym>`, and `<sym>` for code. The members have the
  bytes lld-link writes.
- Not done: section garbage collection (lld-link's default `/opt:ref` drops unreferenced COMDAT
  sections, such as the weak-definition thunks of a library object; they stay here), exports by
  ordinal, under another name or PRIVATE, thread-local storage, resources, debug data,
  `/safeseh` tables.
- The same inputs give the same bytes.

## Tests

- test/unit/link_archive.test.xl: the layout of each flavor, the index offsets, the round trip
  through the reader and the defined symbols of a hand-built ELF64 object.
- test/unit/link_reloc.test.xl: the fields of the relocation types, implicit addends, Arm/Thumb
  call interworking and range errors.
- test/unit/link_macho.test.xl: an arm64 executable linked from an object of the compiler's own
  writer: the header and LC_MAIN, a call through a stub, an `adrp`/`add` pair, a rebase, a bind
  and the import's name in the chained fixups, the signature's place; the export trie of several
  names that share prefixes; a dylib (its id, its exports); a duplicate definition; an x86-64
  object whose SIGNED, SIGNED_4 and BRANCH entries name a section. test/e2e/run.sh links
  c_abi.xl with a clang x86-64 peer and runs it under Rosetta on an arm64 Mac.
- test/unit/link_pe.test.xl: an x86-64 executable linked from an object of the compiler's own
  writer: the headers, a call through a thunk and the import address table, the import
  directory, a DIR64 base relocation; an arm64 object with more than 65535 relocations in one
  section (the NRELOC_OVFL form of the writer, each one applied); an undefined name; a DLL with
  a code and a DATA export (the export directory), and its import library read back to link a
  program against it; an archive of three objects of which the two the program needs are read.
- test/unit/link_elf.test.xl: an aarch64 shared library (ET_DYN, PT_DYNAMIC, the exports, the
  RELATIVE entries of a pointer and a GOT slot, DT_INIT, DT_FINI, DT_SONAME) and an undefined call.
- The Linux rows of test/e2e/run.sh link their programs with the own linker and run them, and
  the shared rows load libraries it linked (shared/, two_libs-shared/ on the five targets); so do
  the macOS rows with the Mach-O linker.
- Checked by hand: xlc linked by the Mach-O linker builds itself to the same bytes (stages 2, 3
  and 4), and `codesign -v` accepts it; `hello.xl` for x86-64 runs under Rosetta.
- Checked by hand against `ld.lld -O0 --no-relax` with a linker script that places each output
  section at our address: every allocated section has the same bytes, for every e2e program on
  the five Linux targets, for the xlc image itself on x86-64, aarch64 and i686, and for c_abi.xl
  with a clang-built peer (non-PIC and PIC, as an object and in an archive) on all five. The only
  differences are expected: lld merges equal `.ARM.exidx` entries and gives i386 a `.got.plt`.
- Checked by hand against `lld-link`: win_api.xl for x86-64, i686 and arm64, and the xlc image
  for x86-64 and arm64. The disassembly is the same once import thunks and slots are named,
  except the thunk area (lld-link's order and padding); the input bytes of `.rdata` and `.data`,
  the base relocations and the imports are the same. lld-link adds a debug directory. The DLL
  win_data_lib.xl on the three machines: the same exports, `.text`, `.data`, base relocations
  and unwind data; the import library has lld-link's member bytes; a program links against
  either linker's import library with either linker. two_objects.xl against two_objects_lib.xl
  as a static `.lib` on the three machines: the same exports and `.data`, the same code except
  the thunk area and the unreferenced COMDAT thunks lld-link drops.
- Checked by hand: a C program linked by `cc` against an xlc static library on macOS; `ld.lld`
  pulls a member out of the GNU archive for x86-64, i686, arm64 and armv7; `lld-link` does the
  same with the `.lib` for x64 and arm64; `llvm-nm --print-armap` reads every flavor.
