# Linker

xlc's own linker lives in src/link/. src/driver (link.xl, and link_elf.xl, link_macho.xl and
link_pe.xl per format; link_common.xl reads the options) hands it the objects, the libraries and the `--link-arg` options; no system tool (`cc`, `ld.lld`, `lld-link`,
`llvm-dlltool`, an archiver) runs. This document describes what it does today.

## Driver

- `--link-arg` takes `-LDIR` (a library directory), `-lNAME` (a library, searched as an
  `@library` one), `-Wl,-rpath,DIR` (a run path; not Windows), `/libpath:DIR` or `-libpath:DIR`
  (Windows), the options of link.exe under "Options of link.exe" below (Windows), and the path of an input file (an object, an archive, a shared object, a dylib or
  text stub, an import library). `-Wl,--image-base=ADDR` and `-Wl,-Tdata=ADDR` place the image of
  a target without an OS (docs/bare-metal.md). Any other option is an error naming it (`parseLinkArgs`); on
  Windows `/word` or `/word:...` is an option, a path such as `/tmp/x.o` a file.
- `--crt MODE` (`none`, the default, `static`, `dynamic` or `ucrt`) links the C library (and its startup) of the
  target: see "Dynamic programs" (Linux), the Mach-O libraries and the PE C runtime below. `static` and
  `ucrt` are for Windows only. Below, "with `--crt`" means a mode other than `none`.
- `--sysroot DIR` (Windows only) names the tree of Microsoft's libraries (driver/win_sysroot.xl).

## Files

- src/link/bytes.xl: little- and big-endian reads from a file's bytes (a `str`; a read past the
  end gives 0) and appends and patches into an output buffer (a `String`).
- src/link/symbols.xl: the object format of a file (ELF32, ELF64, Mach-O 64, COFF) and the
  global symbols it defines. A symbol counts when a linker could resolve a reference with it:
  global or weak binding with a section, common or absolute. A COFF weak external does not count
  (lld-link loads no archive member for it), except in an object that holds nothing else, such as the one of
  libvcruntime that makes `_setjmp` another name of `_setjmpex` (`coffAliases`).
- src/link/archive.xl: the `ar` writer and reader.
- src/link/reloc.xl: the ELF relocation math per machine (the field each type writes, the
  implicit addend of a REL entry), pure functions over one field.
- src/link/arm64.xl: the arm64 instruction fields the ELF, Mach-O and PE linkers fill in the same way
  (`adrp` pages, page offsets, branch distances).
- src/link/elf.xl: the ELF linker of static and dynamic programs and shared libraries
  (`ElfLinker`: `addFile` per object or archive, `addShared` per shared object, `addLast` for
  crtend.o and crtn.o, then `link`).
- src/link/macho.xl: the Mach-O linker (`MachoLinker`: `addFile` per input, then `link`).
- src/link/pe/: the PE/COFF linker (`PeLinker` of index.xl: `setOutput`, `addImport` per imported
  function, `addFile` per object or import library, `pullMembers` while the driver loads the
  default libraries, then `link`; `importLibrary` after a DLL). image.xl holds what the steps share;
  each step is a module of its own: input.xl, resolve.xl, drop.xl, guards.xl, layout.xl,
  relocate.xl, tables.xl, debug.xl, header.xl, implib.xl. peoptions.xl reads the options of link.exe,
  exports.xl holds the exports and writes their directory.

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
long-name members; the linkers read each member's own symbol table.

## ELF executables and shared libraries

`--emit=exe` for Linux and the generic OS links a program with `ElfLinker` (driver/link_elf.xl
`linkElf`) for x86-64, i386, aarch64 and arm (A32 and T32): static, or dynamic with `--crt`;
`--emit=shared` links a shared library with it too.

- Libraries: an `@library` or `-l` library is searched in the `-L` directories (with `--crt`
  also the C library's, below). A static program takes only `libNAME.a`; its members are read
  like any archive's. A shared library and a dynamic program take `libNAME.so` before
  `libNAME.a` per directory: the shared object's definitions become imports and its DT_SONAME
  (else its file name) a DT_NEEDED (see "Shared library"); a `.so` that is a GNU linker script
  adds the files it names (`GROUP`, `INPUT`, `AS_NEEDED`, `-lX`). The library of an
  `@library` function is linked when the prune keeps anything of the function's module, also
  when the program calls none of that library's functions. A library found
  nowhere is an error. `-Wl,-rpath,DIR` adds DT_RUNPATH.
- Shared objects (`addShared`): the definitions of `.dynsym` with their size, type and default
  version (`name@@V` of `.gnu.version_d`; a hidden version is skipped), and its undefined names
  (a program exports a name a shared object references, such as glibc's `_IO_stdin_used`). A
  name two objects define binds to the first. An as-needed object (inside `AS_NEEDED`) is a
  DT_NEEDED only when it gives an import.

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
  LD64_GOT_LO12_NC, JUMP26, CALL26, CONDBR19, TSTBR14, LD_PREL_LO19, MOVW_UABS_G0..G3, MOVW_SABS_G0..G2; arm ABS32,
  REL32, TARGET1/2, PREL31, CALL, JUMP24, PC24, the A32 and T32 MOVW/MOVT (absolute and
  pc-relative), THM_CALL, THM_JUMP24, GOT_PREL, GOT_BREL, V4BX. A call between Arm and Thumb code
  becomes `blx`; a plain branch between them would need a veneer and is an error, as is a branch
  out of range, and a target whose low bits the field cannot hold. Relaxations are not done (a GOT access stays a GOT access).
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
- Dynamic programs (`interp` set, `--crt` on a Linux host): ET_EXEC at the static base, with
  PT_PHDR and PT_INTERP before the PT_LOADs, `.interp`, the dynamic sections as in a shared
  library, PT_GNU_EH_FRAME with `.eh_frame_hdr` (its sorted FDE table; not on arm, which unwinds
  with `.ARM.exidx`), DT_DEBUG, DT_FLAGS BIND_NOW, DT_FLAGS_1 NOW, DT_INIT `_init` and DT_FINI
  `_fini` (crti.o), and the init, fini and preinit arrays. An import is reached as its use
  needs: a call through a stub whose GOT slot a JUMP_SLOT binds; a GOT access through a slot
  GLOB_DAT binds; a pointer in writable data by the absolute relocation; data addressed directly
  is copied into `.bss` (R_*_COPY, the program exports the copy); a function whose address code
  takes is its stub (canonical, exported with the stub's address). A thread-local
  import is reached through its GOT slot (TPOFF64) or pair (DTPMOD64, DTPOFF64); code that adds a
  constant to the thread pointer cannot reach one and is refused. An import that asks for a version gets `.gnu.version` and `.gnu.version_r` entries
  (glibc refuses an unversioned reference to a name of several versions). `__dso_handle` is the
  image's base.
  - The driver's `--crt` inputs, in order: crt1.o (a program), crti.o, crtbegin.o (crtbeginS.o
    for a shared library), the objects and libraries, libgcc.a, libc.so (glibc's is a linker
    script: libc.so.6, libc_nonshared.a, the loader as needed), libgcc_s as needed, then
    crtend.o (crtendS.o) and crtn.o after everything (`addLast`). They are searched in the `-L`
    directories, the multiarch directory of the arch (`/usr/lib/x86_64-linux-gnu`, `i386-`,
    `aarch64-`, `arm-linux-gnueabihf`), `/usr/lib64` or `/usr/lib32`, `/usr/lib`, `/lib`, and
    GCC's directory (`/usr/lib/gcc/<triple>/<version>` of a Linux triple, or its `32` for i386, the
    greatest version whose crtbegin.o has the machine), skipping an ELF file of another machine. The
    interpreter is the first of glibc's and musl's loaders for the arch that exists on the host.
    A Linux host is needed: the files are the host's.
- Thread-locals (docs/thread-local.md): `.tdata` and `.tbss` start the writable segment, and PT_TLS names
  them. In a static program that asks for `__tls_pointer` the first thread's block is `.tls_block`.
- Weak undefined names are 0 in a program, and a weak import in a shared library.
- Not done: thread-locals on 32-bit machines (refused), TLS descriptors, string merging, section garbage collection,
  veneers (a Thumb tail call to an Arm stub is an error), lazy binding.
- Debug information: under `-g` the `.debug_*` sections of every input, a C object's too, are
  joined by name, relocated and written after the loaded contents, at address 0. A file with a
  compressed one gives none. Without `-g` they are left out.
- Output: `.symtab` with the global symbols and the section headers come after the contents. The
  same inputs give the same bytes.

## Mach-O executables and dylibs

`--emit=exe` and `--emit=shared` for macOS link with `MachoLinker` (driver/link_macho.xl
`linkMacho`) for arm64 and x86-64.

- Debug information: the image never holds any. When an object has the debug sections xlc writes
  under `-g` (docs/codegen.md, "Objects"), `debugFile` joins and relocates them into an MH_DSYM
  file with the image's UUID, segments and defined symbols, and the driver writes it as the
  bundle `<output>.dSYM`. The debug sections of clang's objects are left out: the offsets
  between them have no relocations. A build without `-g` leaves an old bundle alone; its UUID
  no longer matches.

- Libraries: an `@library` or `-l` library that is not part of libSystem (`System`, `c`, `m`,
  `pthread` and `dl` are) is searched as `cc` searches it: in the `-L` directories, then
  LIBRARY_PATH, the SDK's usr/lib (SDKROOT, else the command line tools' or Xcode's SDK) and
  /usr/local/lib; per directory `libNAME.tbd`, `libNAME.dylib`, then `libNAME.a`. Not found
  there, it is searched as a framework: `NAME.framework` in the `-L` directories, the SDK's
  System/Library/Frameworks, /System/Library/Frameworks and /Library/Frameworks, its binary or
  its `NAME.tbd` stub (under Versions/Current, Versions/A or the framework root). A text stub or
  a dylib (also a universal one) gives its install name and versions: the output loads it
  (LC_LOAD_DYLIB, ordinal 2 on) and the imports an `@library` names bind to it. The library of an
  `@library` function is loaded when the prune keeps anything of the function's module, also when
  the program calls none of that library's functions, so an Objective-C class of a framework is
  found at run time; a module the program does not reach adds no library. The linker does not check that the named library exports an import: a name bound to the
  wrong library fails at load time in dyld. A `-l` library,
  or a dylib or stub among the input files, binds the names no library is named for by flat
  lookup (library ordinal 0xfe: dyld searches every loaded image). An archive is linked in. A
  library found nowhere is an error. `-Wl,-rpath,DIR` adds an LC_RPATH.
- `--crt` (C++ code): the SDK's libc++ is loaded too, flat lookup binds the C++ runtime's names,
  and `__eh_frame` is kept and `__unwind_info` written, so exceptions unwind.

- Input: 64-bit Mach-O objects (ours and prebuilt ones) and `ar` archives of them, read as the
  ELF linker reads them. Debug sections are dropped; `__eh_frame` and `__compact_unwind` too
  unless `--crt` (xlang code unwinds with its own tables).
- Thread-locals: `__thread_data` ends the file part of `__DATA` and `__thread_bss` starts its zero-filled
  part, so the block is one range; the third word of a descriptor is the offset in it. A load of
  the pointer to a descriptor of this image becomes its address; an imported one gets a GOT slot.
- Unwind info (`--crt`): `__unwind_info` (version 1) from the objects' `__compact_unwind`
  entries, sorted by function: the common encodings table is empty, the personalities are
  GOT slots (ARM64_RELOC_POINTER_TO_GOT in a CIE uses the same slots), the LSDA index lists the
  functions with one, and the second-level pages are regular ones (511 entries at most). A
  function only an `__eh_frame` FDE describes gets the DWARF mode with the FDE's offset
  (0x03000000 on arm64, 0x04000000 on x86-64); an entry of encoding 0 ends a function where no
  other starts.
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

`--emit=exe` and `--emit=shared` for Windows link with `PeLinker` (driver/link_pe.xl `linkPe`)
for x86-64 (PE32+), i686 (PE32) and arm64 (PE32+). It writes the import tables itself, so no
import library and no `llvm-dlltool` is needed, and it writes a DLL's own import library.

- Libraries: a `-l` library is `NAME.lib` (`.lib` added when the name has no extension),
  searched in the `/libpath:` and `-L` directories, then the sysroot or, without `--sysroot`, LIB;
  the name's case ignored.
- `--sysroot DIR`: an xwin splat, or a copy of Visual Studio's `VC` and of `Windows Kits`
  (docs/pc-windows-msvc/layouts.md, section 7). Directory names match without case and the newest
  version is taken. A tree without libraries for the target's CPU is an error.
- Own import tables (src/link/dlls): a library that is not found is replaced by the table of its DLL when there is
  one: kernel32, ntdll, user32, gdi32, advapi32, ws2_32, bcrypt, ucrtbase, the 15 sets api-ms-win-crt-*, ntoskrnl, hal
  and fltmgr. A name is taken from
  them only when nothing else defines it; an i386 `_Sleep@4` finds `Sleep`. The harness command `exports` makes the
  tables from the DLLs of Windows.
- `--crt` (a program): `static` links libcmt.lib, libvcruntime.lib, libucrt.lib and kernel32.lib
  (cl.exe /MT), `dynamic` msvcrt.lib, vcruntime.lib, ucrt.lib and kernel32.lib (/MD); then every
  library a `/DEFAULTLIB` directive of a read object names and no `/NODEFAULTLIB` excludes,
  until no member read names another; searched as `-l` libraries. The entry is the CRT's
  `mainCRTStartup` (`_mainCRTStartup` on i686). `ucrt` links no library: the own tables of the
  api-ms-win-crt-* sets, ucrtbase, kernel32 and ntdll give the names. `mainCRTStartup` is an object of the linker
  (src/link/ucrtstart.xl). The entry of a DLL and the parts of the runtime that no DLL exports are listings of machine
  code (src/link/crt), of which each becomes an object that is read like the member of a library. A `/DEFAULTLIB` that
  names a part of Microsoft's runtime is passed over then, as is one that is not found. Without `--crt` the directives name nothing to
  load, as with `/nodefaultlib`.

- Input: COFF objects (ours and prebuilt ones) and `ar` archives (static libraries and import
  libraries, mixed members allowed). An object member is read when it defines a name that is
  still undefined and not satisfied by a weak external's alias, or the X of an `__imp_X` no
  import names; the loop runs until nothing more is read, so archive order does not matter.
  Sections with
  IMAGE_SCN_LNK_REMOVE or IMAGE_SCN_LNK_INFO, the `.debug*` and `.llvm*` sections and the volatile
  metadata and checksum tables (`.voltbl`, `.chks64`) are dropped; the lists of control flow guard and safe
  SEH (`.gfids`, `.giats`, `.gljmp`, `.gehcont`, `.sxdata`) are read for the tables below; a section with
  IMAGE_SCN_LNK_NRELOC_OVFL has its relocation count in the first relocation entry. An object of
  machine 0 is read for any machine (libcmt's alias maps are such members). A /bigobj object is read as
  a plain one (link/coff.xl knows the two headers). A /GL object (the same signature, another class) is
  refused as an input file. An
  archive member that is no object of the link's machine is not read: a /GL object, an
  object of another machine (ARM64EC in an arm64 library) or another kind of file; a name only
  it defines stays undefined. A short import of another machine is not read either. A short
  import member of an archive declares one import, by the name its name type gives (NAME,
  NOPREFIX, UNDECORATE, NAME_EXPORTAS) or by ordinal; the objects may name it by its
  symbol too (i686 `_Sleep@4`, so `__imp__Sleep@4`, imports `Sleep`). Its `.idata$` objects
  are not read, the linker writes the tables (src/link/imports.xl holds the imports).
- An export list is a module-definition file (`.def` with `LIBRARY file` and `EXPORTS`) of another library,
  given as an input. It stands for that library's import library: its names resolve, `NAME @N NONAME` is
  imported by the ordinal N, and an `@library` import it does not hold is an error that names the function and
  the export one typing slip away. A library without a list is not checked: Windows finds a wrong name when it
  loads the image, and does not say which one it is. It is not the list of what the output exports (`/DEF`).
- Options of link.exe (src/link/peoptions.xl), from the objects' directives (`.drectve`, options separated by
  blanks, an argument maybe quoted, a UTF-8 BOM skipped) and from `--link-arg`, which counts first. A bad
  argument is an error. An unknown option, such as `/FAILIFMISMATCH`, is ignored in a directive and an error in
  `--link-arg`.
  - `/EXPORT:[name=]sym[,@N[,NONAME]][,DATA][,PRIVATE][,EXPORTAS,name]` (src/link/exports.xl). `name=dll.sym`
    is a forward. PRIVATE leaves the export out of the import library.
  - `/DEFAULTLIB:lib` and `/NODEFAULTLIB:lib` (lowercase, `.lib` added; they count with `--crt` only).
  - `/ALTERNATENAME:X=Y` (X takes Y's value when nothing defines or imports X); `/INCLUDE:sym` (sym must be
    defined, and an archive member defining it is read).
  - `/MERGE:from=to`: the section goes into `to`, which takes the name when there is no such section. The first
    merge of a section counts. The tables of the linker go along with `.rdata`, and `to` keeps its flags.
    `.rsrc` and `.reloc` are refused. `.tls`, `.fptable` and `.pdata` stay on their own, also for `/MERGE`.
  - `/SECTION:name,[!]{DEKPRSW}[,ALIGN=N]`: the flags of the section; the alignment is read and not used.
  - `/STACK:reserve[,commit]` (programs only), `/HEAP:reserve[,commit]`, `/ENTRY:name`. A `/STACK` without a
    commit commits 4 KiB.
  - `/CETCOMPAT[:NO]`, x86-64 only: the image keeps the shadow stack right. `--cet=on` is the same.
  - `/RELEASE`: the header CheckSum; a program of the native subsystem has it anyway.
  - `/OPT:REF`, `NOREF`, `ICF[=N]`, `NOICF` (`dropSections`; src/link/fold.xl holds the graph). REF drops the
    COMDAT sections that nothing reaches from the entry, the exports, the `/INCLUDE` names, the TLS and load
    configuration directories and the sections that are no COMDAT, and the imports only they name. ICF keeps one of
    equal COMDAT sections: functions, `.pdata`, `.xdata` and the vtables of C++ (`??_7`), so two functions may
    have one address, as with link.exe. Both are on by default, and off with `-g`. ICF follows REF.
  - `/SAFESEH[:NO]` (i686): the table of handlers and NO_SEH in an image without any. By default they are left
    out when an object does not have the bit of `@feat.00`; with `/SAFESEH` that is an error.
  - `/GUARD:cf[,nolongjmp][,ehcont]`, `/GUARD:NO`: the tables of control flow guard and GUARD_CF in the header
    (src/link/guard.xl). `--guard=cf` gives this option too.
- The load configuration (`_load_config_used`) is taken from a library that has it, but not for a driver. When none
  has it and the image needs one, for `/GUARD:cf`, for handlers of `/SAFESEH`, for guarded code or for the stack cookie, the linker makes it (src/link/loadconfig.xl).
  For a driver it names the cookie only when an object defines one, and defines none itself.
  Windows gives the word `__security_cookie` it names a value of its own in each process.
- Resolution: one definition per external name; two strong ones are an error. A COMDAT section
  is kept once per leader name; an associative one (selection 5) is kept with its leader. A weak
  external (storage class 105) takes its alias when nothing defines the name. A common symbol
  takes the largest size and goes to the zero-filled end of `.data`. The entry is required, so
  an archive member defining it is read. Linker-defined when nothing defines them (as lld-link):
  `__ImageBase` (RVA 0), and absolute 0, with no base relocation, the control flow guard names
  (`__guard_fids_table`, `__guard_flags` ...), `__enclave_config` and `__safe_se_handler_table`
  and `__safe_se_handler_count` that the CRT's load configuration refers to; i686 adds a `_`.
- Imports: kernel32 `ExitProcess` (the object's `mainCRTStartup` ends with it), every
  `@library` function and declared global, from `<library>.dll` with the library name in lowercase, and the imports
  of the import libraries among the inputs. Every other undefined name is an error. A call of
  an import goes to a thunk at the end of `.text` that jumps through its address slot (x86-64 `jmp [rip+slot]`, i686 `jmp [slot]` with a base
  relocation, arm64 `adrp`/`ldr`/`br x16`); `__imp_X` is the slot itself. `__imp_X` of a name
  the image defines is a slot in `.rdata` holding its address (a GOT access of the object).
- Exports: the `/EXPORT` symbols of all objects, each defined (a weak external through its
  alias), sorted by export name (an i386 `_name` exports as `name`). An export without an ordinal of its own
  gets the next one after the highest one given, in that order; the lowest ordinal is the base. Two exports
  with the same ordinal are an error.
  The export directory, the image's file name, the address, name pointer and ordinal tables and
  the names follow the import area in `.rdata`, packed as lld-link lays them out. A program has
  one too when its objects name exports (lld-link does the same).
- Layout: the headers (DOS header with e_lfanew 0x40, the PE header, the optional header with
  16 data directories), then `.text`, `.rdata` (with `.xdata`, `.CRT`, the import directory,
  the lookup and address tables, the hint/name entries and DLL names, the export area), `.data`
  (zero-filled data last), `.tls`, `.fptable` (the C runtime's function pointer table, which it
  makes read-only after filling it, so it shares its page with nothing), `.pdata` and `.reloc`,
  each on a 4 KiB page, the file
  aligned to 512 bytes. The image base is lld-link's default: 0x140000000 for a program
  (0x400000 for i686), 0x180000000 for a DLL (0x10000000 for i686). Input sections merge by the
  name before `$` and sort by the full name, so `.rdata$xlhka` .. `$xlhkz` (the hook table) and
  the C runtime's `.CRT$XCA` .. `$XCZ` and `.tls` .. `.tls$ZZZ` come in order across objects.
  `.CRT` goes to `.rdata` whatever its flags (as lld-link). x86 code is padded with `int3`.
- Directories: export, import, exception (`.pdata`), base relocations, IAT, TLS (`_tls_used`,
  40 bytes, or `__tls_used`, 24 bytes, on i686) and load configuration (`_load_config_used`,
  `__load_config_used` on i686; its size is the structure's first field), each when present.
  Without a C runtime the linker makes the TLS directory itself (docs/thread-local.md).
- Relocations: x86-64 ADDR64, ADDR32, ADDR32NB, REL32 (and REL32_1..5), SECTION, SECREL; i386
  DIR32, DIR32NB, REL32, SECTION, SECREL; arm64 ADDR64, ADDR32, ADDR32NB, REL32, BRANCH26, BRANCH19,
  BRANCH14, PAGEBASE_REL21, REL21, PAGEOFFSET_12A, PAGEOFFSET_12L, SECTION, SECREL,
  SECREL_LOW12A, SECREL_HIGH12A, SECREL_LOW12L. A SECREL is relative to its output section
  (`.tls` for a thread-local). Every absolute address gets a base relocation (DIR64, or HIGHLOW
  for i386), one block per page, except the address of an absolute symbol.
- A driver (`--emit=driver`): the entry is `GsDriverEntry` (`_GsDriverEntry@8` on i686), nothing is imported but what
  the program names, with the extension it gives (`@library("ntoskrnl.exe")`; `.dll` is added to a name
  without one), and a sysroot gives its `km` libraries only. Subsystem NATIVE, OS version 10.0, no
  TERMINAL_SERVER_AWARE, 1 MiB/4 KiB of stack, and the CheckSum, computed last (`imageCheckSum`). An import
  of a common user-mode library (`isUserMode`) is an error: Windows would not load the driver.
  `driverFlags` marks `INIT` and `.reloc` DISCARDABLE and every other section but `PAGE...` NOT_PAGED. A
  section with code and writable data is an error, in the input and in the image.
- An input section whose name does not start with `.` or `_` (`INIT`, `PAGE`, `PAGEDATA`) is a section of its
  own in the image, joined over the objects by the name before `$`. The image keeps 8 bytes of the name.
- `--subsystem console|windows|native` sets the subsystem of a program; the entry stays
  `mainCRTStartup`. `--integrity-check` sets FORCE_INTEGRITY.
- Header fields: subsystem console, DYNAMIC_BASE, NX_COMPAT and TERMINAL_SERVER_AWARE
  (HIGH_ENTROPY_VA too for PE32+), 8 MiB of stack reserved and 4 KiB
  committed, OS version 6.0 (6.2 for arm64). A DLL adds IMAGE_FILE_DLL, has subsystem GUI and no
  TERMINAL_SERVER_AWARE (what lld-link writes without `/subsystem`); its entry is
  `_DllMainCRTStartup`. The time stamp is a hash of the image, as `lld-link /Brepro` writes it.
- Import library of a DLL (`importLibrary`, written by the driver as `out.lib`): a COFF archive
  whose members all carry the DLL's file name: the import descriptor object (`.idata$2` with
  three ADDR32NB/DIR32NB relocations, `.idata$6` with the name, `__IMPORT_DESCRIPTOR_<dll>`), the
  null import descriptor (`.idata$3`), the null thunk (`.idata$5` and `.idata$4`,
  `\x7f<dll>_NULL_THUNK_DATA`), then one short import member per export (code or data, name type
  NAME, or NOPREFIX for i386) defining `__imp_<sym>`, and `<sym>` for code. The members have the
  bytes lld-link writes.
- Resources (link/resources.xl): a `.res` file is an input like an object, known by its first bytes. All of them
  become one COFF object with `.rsrc$01` and `.rsrc$02`, as cvtres.exe makes, so `.rsrc` needs no other care.
  Two resources with the same type, name and language are an error, and so are two objects of cvtres.exe.
- `--link-arg /MANIFEST:EMBED[,ID=N]` adds a manifest as a resource, ID 1 in a program and 2 in a DLL, with what
  `/MANIFESTUAC` and `/MANIFESTDEPENDENCY` say. `/MANIFESTINPUT:FILE` merges a manifest into it (src/link/manifest.xl):
  an element that a manifest has once takes the children of both, another one stays once for each content, and two
  values of one attribute are an error. `/MANIFEST`, or `/MANIFESTDEPENDENCY` without `/MANIFEST:EMBED`, writes the
  manifest to OUTPUT.manifest or to the file of `/MANIFESTFILE:FILE`.
- The debug directory in `.rdata` always has a REPRO entry with no data: the time stamps are a hash. `/CETCOMPAT` adds
  the entry of the further DLL characteristics with the bit CET_COMPAT.
- `--link-arg /NATVIS:FILE` and `/SOURCELINK:FILE` put a file into the PDB as a named stream; without `-g` they do
  nothing. Both may be given more than once.
- `-g`: the CodeView sections of the objects go into `<output stem>.pdb` (link/pdb.xl), which the
  debug directory in `.rdata` names without a directory. The records of a C or C++ compiler go in as
  well as those of xlc; link/cvrecords.xl knows where each has an index. A symbol not known is left
  out, a type not known becomes "no type", and an object whose CodeView is damaged gives its public
  names only. The types come from `.debug$T` (link/pdbtypes.xl), or
  - `cl /Yc` and `/Yu`: the first ones from the `.debug$P` of the object of the precompiled header,
    which must be linked too.
  - `cl /Zi`: from the PDB the object names, at its path or under its name next to the object or the
    library. Without that PDB, or when its GUID is another one, the object keeps its functions and
    lines and has no types; this is not reported.
  The last module, `* Linker *`, lists the sections and the input sections in each. It has no
  S_ENVBLOCK: a directory and a command line would make equal inputs give other bytes.
- The function table (`.pdata`) is sorted by address: the system searches it by halves.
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
  object whose SIGNED, SIGNED_4 and BRANCH entries name a section. The e2e suite links
  c_abi.xl with a clang x86-64 peer and runs it under Rosetta on an arm64 Mac.
- test/unit/link_pe.test.xl: an x86-64 executable linked from an object of the compiler's own
  writer: the headers, a call through a thunk and the import address table, the import
  directory, a DIR64 base relocation; an arm64 object with more than 65535 relocations in one
  section (the NRELOC_OVFL form of the writer, each one applied); an undefined name; a DLL with
  a code and a DATA export (the export directory), and its import library read back to link a
  program against it; an archive of three objects of which the two the program needs are read;
  on hand-made objects the directives (`/DEFAULTLIB`, `/NODEFAULTLIB`, `/ALTERNATENAME`,
  `/INCLUDE`) and the TLS and load configuration directories, a SECREL into `.tls`,
  `__ImageBase` and an absolute `__guard_flags` without a base relocation.
- test/unit/link_pdb.test.xl: CodeView through the COFF writer into the PDB, read back; hand-made
  records of a C++ compiler, types in a PDB and in a precompiled header; a damaged section. The e2e
  case debug_cpp (Windows x64) has cdb show the types of objects of cl.exe.
- test/unit/link_elf.test.xl: an aarch64 shared library (ET_DYN, PT_DYNAMIC, the exports, the
  RELATIVE entries of a pointer and a GOT slot, DT_INIT, DT_FINI, DT_SONAME), an undefined call,
  imports of a library (aarch64 and i386), and a dynamic program (PT_PHDR, PT_INTERP, DT_NEEDED
  of a used and not of an unused as-needed object, JUMP_SLOT, COPY, DT_FLAGS_1).
- test/unit/link_args.test.xl: the `--link-arg` options taken and refused per OS, and the
  inputs of a GNU linker script.
- The e2e suite: crt_cxx.xl links C++ with exceptions and a static constructor under `--crt`
  on macOS (arm64, x86-64 under Rosetta) and on a Linux host (with `-lstdc++`); exit.xl links
  with `--crt` on a Linux host and, with the MSVC CRT, for the three Windows machines.
- The Linux rows of the e2e suite link their programs with the own linker and run them, and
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
  the base relocations and the imports are the same. A DLL with six resources has the same tree and debug directory in
  llvm-readobj; lld-link starts the data at a multiple of 16, not 8, and has the texts in the order of the
  `.res` file. The DLL
  win_data_lib.xl on the three machines: the same exports, `.text`, `.data`, base relocations
  and unwind data; the import library has lld-link's member bytes; a program links against
  either linker's import library with either linker. two_objects.xl against two_objects_lib.xl
  as a static `.lib` on the three machines: the same exports and `.data`, the same code except
  the thunk area and the unreferenced COMDAT thunks lld-link drops.
- Checked by hand: a C program linked by `cc` against an xlc static library on macOS; `ld.lld`
  pulls a member out of the GNU archive for x86-64, i686, arm64 and armv7; `lld-link` does the
  same with the `.lib` for x64 and arm64; `llvm-nm --print-armap` reads every flavor.
