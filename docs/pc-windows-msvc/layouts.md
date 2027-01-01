# Layouts and numbers of the pc-windows-msvc target

What the code of the target is written from, each with its source. All values are little-endian. A
number not listed here or in docs/codegen.md and docs/linker.md MUST be read from its source and added
before code uses it.

## 1. Unwind data, x86-64

Source: https://learn.microsoft.com/en-us/cpp/build/exception-handling-x64

- RUNTIME_FUNCTION: begin, end, UNWIND_INFO; three u32 RVAs, 4-aligned, sorted by begin.
- UNWIND_INFO, 4-aligned:

| Byte | Field |
|---|---|
| 0 | version (bits 0-2, 1), flags (bits 3-7) |
| 1 | size of the prolog |
| 2 | count of code slots |
| 3 | frame register (bits 0-3), its offset / 16 (bits 4-7) |
| 4 | the slots, u16 each, padded to an even count |
| then | EHANDLER or UHANDLER: RVA of the handler, then its data. CHAININFO: a RUNTIME_FUNCTION |

- Flags: EHANDLER 1 (called to find a handler), UHANDLER 2 (called in an unwind), CHAININFO 4.
- A slot: prolog offset (byte 0), operation (bits 8-11), info (bits 12-15).

| Operation | Number | Slots | Meaning |
|---|---|---|---|
| PUSH_NONVOL | 0 | 1 | `push` of register info |
| ALLOC_LARGE | 1 | 2 or 3 | info 0: size / 8 in a u16; info 1: size in a u32 |
| ALLOC_SMALL | 2 | 1 | info * 8 + 8 bytes |
| SET_FPREG | 3 | 1 | frame register = rsp + offset |
| SAVE_NONVOL | 4 | 2 | register info at offset / 8 |
| SAVE_XMM128 | 8 | 2 | xmm info at offset / 16 |

- The handler: `EXCEPTION_DISPOSITION f(EXCEPTION_RECORD *, u64 EstablisherFrame, CONTEXT *,
  DISPATCHER_CONTEXT *)`.
- DISPATCHER_CONTEXT begins: ControlPc, ImageBase, FunctionEntry, EstablisherFrame, TargetIp,
  ContextRecord, LanguageHandler, HandlerData, HistoryTable; 8 bytes each. Then ScopeIndex, u32.
- Flags of the EXCEPTION_RECORD in an unwind (winnt.h): UNWINDING 0x2, EXIT_UNWIND 0x4,
  TARGET_UNWIND 0x20, COLLIDED_UNWIND 0x40.

## 2. Unwind data, arm64

Source: https://learn.microsoft.com/en-us/cpp/build/arm64-exception-handling

- The header word of a record: function length / 4 (bits 0-17), version (18-19), X (20), E (21), epilog
  count (22-26), code words (27-31). With both counts 0 a second word holds them: epilog count (0-15),
  code words (16-23).
- X = 1: after the codes come the RVA of the handler and its data.

## 3. C scope tables

Source: https://microsoft.github.io/windows-docs-rs/doc/windows/Win32/System/SystemServices/struct.SCOPE_TABLE_AMD64_0.html

- The handler data of `__C_specific_handler`: a u32 count, then per scope BeginAddress, EndAddress,
  HandlerAddress, JumpTarget, u32 RVAs each.
- JumpTarget 0: `__finally`, HandlerAddress is its function. Else `__except`: HandlerAddress is the filter
  function, or 1 for a filter that always takes the exception.

`RtlUnwindEx(TargetFrame, TargetIp, ExceptionRecord, ReturnValue, ContextRecord, HistoryTable)` runs the
UHANDLERs up to TargetFrame and goes on at TargetIp with ReturnValue in the result register
(https://learn.microsoft.com/en-us/windows/win32/api/winnt/nf-winnt-rtlunwindex).

## 4. Objects

Source: LLVM, llvm/include/llvm/BinaryFormat/COFF.h. The PE specification names neither.

- `@feat.00`, an absolute symbol whose value is a set of bits: SAFESEH 0x1, `/GS` 0x100, `/sdl` 0x200,
  `/guard:cf` 0x800, `/guard:ehcont` 0x4000, `/kernel` 0x40000000.
- `/bigobj` header, 56 bytes: u16 0, u16 0xffff, u16 version (2 or more), u16 machine, u32 time stamp,
  the UUID c7 a1 ba d1 ee ba a9 4b af 20 fa f6 6a a4 dc b8, four unused u32, u32 section count, u32
  file offset of the symbols, u32 symbol count. The section headers follow it.
- A `/bigobj` symbol record has 20 bytes: the section number is an i32 at byte 12, the type is at 16, the
  storage class at 18, the count of auxiliary records at 19. An auxiliary record has the 18 bytes of a plain
  one and 2 more; the section an associative COMDAT section goes with has its high 16 bits at byte 16.
- A plain object holds at most 65279 sections (0xfeff); of its u16 section numbers the ones above are the
  negative ones, -1 for an absolute symbol.
- A section name is `/` and the decimal offset in the string table, or `//` and 6 base64 digits, the
  highest first, when the offset is above 9999999.

## 5. Images

Source: https://learn.microsoft.com/en-us/windows/win32/debug/pe-format

- Subsystem: NATIVE 1, WINDOWS_GUI 2, WINDOWS_CUI 3, EFI_APPLICATION 10.
- DllCharacteristics: HIGH_ENTROPY_VA 0x20, DYNAMIC_BASE 0x40, FORCE_INTEGRITY 0x80, NX_COMPAT 0x100,
  NO_SEH 0x400, WDM_DRIVER 0x2000, GUARD_CF 0x4000, TERMINAL_SERVER_AWARE 0x8000.
- Section flags of drivers: MEM_DISCARDABLE 0x02000000, MEM_NOT_PAGED 0x08000000.
- CheckSum, at byte 64 of the optional header in PE32 and PE32+: the loader checks it for every driver,
  every DLL loaded at boot and every DLL of a critical process. It is what CheckSumMappedFile gives
  (https://learn.microsoft.com/en-us/windows/win32/api/imagehlp/nf-imagehlp-checksummappedfile): the sum
  of the file's u16 words with the field taken as 0, each carry out of bit 15 added back, plus the file's
  length as a u32.

## 6. Drivers

- The entry gets the DRIVER_OBJECT and the registry path (a UNICODE_STRING) and returns an NTSTATUS.
- A kernel stack is about three pages
  (https://learn.microsoft.com/en-us/windows-hardware/drivers/kernel/using-the-kernel-stack).
- x64: SSE registers are free to use; x87 and MMX are not available; AVX state MUST be saved with
  KeSaveExtendedProcessorState, and never in an interrupt service routine
  (https://learn.microsoft.com/en-us/windows-hardware/drivers/kernel/using-floating-point-or-mmx-in-a-wdm-driver).
- Memory integrity (HVCI): no section both writable and executable, section alignment a multiple of
  0x1000, no import address table in an executable section, no code made at run time.

## 7. Where the libraries lie

`<arch>` is the last directory; its case differs between packages (`ARM64`, `arm64`).

| Libraries | xwin splat | Installed kits | NuGet package |
|---|---|---|---|
| CRT | `crt/lib/<arch>` | `VC/Tools/MSVC/<ver>/lib/<arch>` | none |
| um | `sdk/lib/um/<arch>` | `Windows Kits/10/Lib/<ver>/um/<arch>` | Microsoft.Windows.SDK.CPP.*: `c/um/<arch>` |
| ucrt | `sdk/lib/ucrt/<arch>` | `Windows Kits/10/Lib/<ver>/ucrt/<arch>` | the same: `c/ucrt/<arch>` |
| km | none | `Windows Kits/10/Lib/<ver>/km/<arch>` | Microsoft.Windows.WDK.*: `c/Lib/<ver>/km/<arch>` |

- xwin names the architectures x86_64, aarch64 and x86; with `--preserve-ms-arch-notation` x64, arm64
  and x86 (https://github.com/Jake-Shadle/xwin).
- The NuGet paths are those of version 10.0.26100.6584. Every package needs its license accepted.

## 8. Tables of the load configuration

Sources: https://learn.microsoft.com/en-us/windows/win32/debug/pe-format#load-configuration-layout,
https://learn.microsoft.com/en-us/cpp/build/reference/safeseh-image-has-safe-exception-handlers, and LLVM 23.1.7,
lld/COFF/Writer.cpp (`createSEHTable`, `createGuardCFTables`).

- `_load_config_used` of the C runtime (`__load_config_used` on i386) is the directory. Its fields refer to
  names the linker defines: a table and a count each, `__safe_se_handler_`, `__guard_fids_`, `__guard_iat_`,
  `__guard_longjmp_`, `__guard_eh_cont_` with `table` or `count`; and `__guard_flags`.
- A table is u32 RVAs, ascending, each once. An object lists the entries as u32 indexes into its symbol
  table, in `.sxdata`, `.gfids$y`, `.giats$y`, `.gljmp$y` and `.gehcont$y`.
- `__guard_flags`: CF_INSTRUMENTED 0x100, CF_FUNCTION_TABLE_PRESENT 0x400, CF_LONGJUMP_TABLE_PRESENT 0x10000,
  EH_CONTINUATION_TABLE_PRESENT 0x400000. Without /guard:cf it is 0x100 when an object has the bit 0x800 of
  `@feat.00`, else 0.
- `/guard:cf`: of an object without that bit, each function (symbol type 0x20) that a relocation names is in the
  table, on i386 not for a REL32. The entry and the exported functions are in it too. Each section with a
  function of the table is aligned to 16 bytes.
- The directory up to GuardEHContinuationCount is 0x118 bytes, on i386 0xac. Offsets of the fields that hold an
  address or a table (64-bit, i386; llvm/Object/COFF.h, `coff_load_configuration64`): SecurityCookie 0x58, 0x3c;
  SEHandlerTable 0x60, 0x40; GuardCFCheckFunctionPointer 0x70, 0x48; GuardCFDispatchFunctionPointer 0x78, 0x4c;
  GuardCFFunctionTable 0x80, 0x50; GuardFlags 0x90, 0x58; GuardAddressTakenIatEntryTable 0xa0, 0x68;
  GuardLongJumpTargetTable 0xb0, 0x70; GuardEHContinuationTable 0x108, 0xa4. A count follows each table.
- The two function pointers lead to words of the image, `__guard_check_icall_fptr` and
  `__guard_dispatch_icall_fptr` in `.00cfg`. Windows writes its functions there; until then the words lead to a
  `ret` and to a jump to the target.
- The contract of these functions (LLVM 23.1.7, llvm/lib/Transforms/CFGuard/CFGuard.cpp and the calling conventions
  of the targets): the check takes the target in x15 (arm64) or ecx (i386), keeps it and the argument registers, and
  returns; the dispatch function of x86-64 takes the target in rax, keeps the argument registers and jumps there. A
  target of no table ends the program with STATUS_STACK_BUFFER_OVERRUN (0xc0000409).
- `/SAFESEH` needs the bit 1 of `@feat.00` in every object. With no handler at all the image has NO_SEH.

## 9. Resources and the debug directory

Sources: https://learn.microsoft.com/en-us/windows/win32/menurc/resourceheader,
https://learn.microsoft.com/en-us/windows/win32/debug/pe-format#the-rsrc-section, and LLVM 23.1.7,
llvm/lib/Object/WindowsResource.cpp, lld/COFF/DriverUtils.cpp (`createDefaultXml`) and lld/COFF/Writer.cpp.

- A `.res` file is a list of resources, each at a multiple of 4: u32 size of the data, u32 size of the header,
  the type, the name, padding to 4, u32 DataVersion, u16 MemoryFlags, u16 LanguageId, u32 Version, u32
  Characteristics, the data. A type or name is 0xffff and a u16 number, or a UTF-16 text with a 0 at its end.
  The first resource is empty: header 32 bytes, type 0, name 0.
- `.rsrc`: a tree of directories by type, name and language. A directory is u32 Characteristics, u32 TimeDateStamp,
  u16 MajorVersion, u16 MinorVersion, u16 number of entries with a text, u16 number of the others, then the
  entries, texts first, each group ascending. An entry is the id, or 0x80000000 and the offset of the text
  (u16 length, UTF-16), then the offset of a data entry, or 0x80000000 and the offset of a directory. Offsets
  count from the start of `.rsrc`.
- A data entry is u32 RVA, u32 size, u32 code page (0), u32 0. The data starts at multiples of 8.
- Order: the directories by level, the data entries, the texts, padding to 4 (`.rsrc$01`); the data (`.rsrc$02`).
- A manifest has type 24. The one the linker makes has language 1033.
- Debug directory entry: 28 bytes; type 2 is CODEVIEW, 16 is REPRO, 20 the further DLL characteristics. The REPRO entry has
  the size and both addresses 0 and comes after CODEVIEW. That of type 20 comes last and points at a u32, in which bit 0
  is CET_COMPAT.

## 10. Source files and the build record

Sources: https://github.com/microsoft/microsoft-pdb/blob/master/include/cvinfo.h; LLVM,
llvm/lib/CodeGen/AsmPrinter/CodeViewDebug.cpp and llvm/include/llvm/DebugInfo/CodeView/CodeView.h.

- An entry of the file table (DEBUG_S_FILECHKSMS): u32 offset of the path, u8 size of the hash, u8 kind (0 none, 1 MD5,
  2 SHA-1, 3 SHA-256), the hash, padding to 4.
- S_OBJNAME: u32 signature (0), the path. It comes first in the first symbols of the object.
- S_BUILDINFO: the id of an LF_BUILDINFO: u16 count (5), then the ids of LF_STRING_ID records: directory, compiler,
  source, PDB of the types, command line. It has a subsection of its own.
- LF_STRING_ID: u32 id of a list of parts (0), the text.

## 11. Files of the user in the PDB

Sources: LLVM 23.1.7, llvm/lib/DebugInfo/PDB/Native (PDBFileBuilder.cpp, NamedStreamMap.cpp) and
llvm/include/llvm/DebugInfo/PDB/Native (HashTable.h, RawTypes.h); for Source Link,
https://github.com/microsoft/perfview/blob/main/src/TraceEvent/Symbols/NativeSymbolModule.cs.

- Stream 1 finds a stream by name: u32 bytes of names, the names, then a hash table from the offset of a name to
  the stream. The hash is the low 16 bits of the string hash of `/names`.
- A hash table: u32 entries, u32 places, u32 words and the bits of the places in use, the same for deleted places,
  then key and value of each entry in the order of the places. The next free place is taken. A table with N
  places has at most N * 2 / 3 entries.
- Source Link: the JSON file as it is, in the stream `sourcelink`, or several in `sourcelink$1`, `sourcelink$2`.
- Natvis: the file as it is, in the stream `/src/files/` with the path in small letters and with `\`.
  `/src/headerblock` lists them: u32 version 19980827, u32 size of the stream, 56 zero bytes, a hash table. The key
  and, in its low 16 bits, the hash are the offset of that path in `/names`. The value is 40 bytes: u32 40, u32
  version, u32 CRC-32 with start 0 and no inversion, u32 size of the file, u32 path as given (an offset in
  `/names`), u32 object name (1), u32 the key again, u8 compression, u8 virtual, 10 zero bytes.

## 12. Manifests of the user

Source: link.exe and mt.exe of Visual Studio 2022 on the windows-2025 runner, each case linked and its manifest read
back; https://learn.microsoft.com/en-us/cpp/build/reference/manifestinput-specify-manifest-input.

- `/MANIFESTINPUT` without `/MANIFEST:EMBED` is LNK1220.
- link.exe writes `IMAGE.manifest` for `/MANIFEST` and for `/MANIFESTDEPENDENCY`, and none without an option.
- Two manifests: `<trustInfo>`, `<application>`, `<windowsSettings>` and `<compatibility>` are merged; the same
  `<supportedOS>` or `<dependency>` twice is there once; two values of `<dpiAware>` are both kept; two values of `level`
  are the error c1010001, also with `/MANIFESTUAC` left at its default; the namespaces asm.v2 and asm.v3 match.
- A file that is no XML is c1010070, one with another root than `<assembly>` c1010005.

## 13. Data of C++ on x86-64 and arm64

Sources: LLVM, clang/lib/CodeGen/MicrosoftCXXABI.cpp, llvm/lib/CodeGen/AsmPrinter/WinException.cpp; cl.exe objects
of the windows-2025 runner read with dumpbin. An RVA is a u32; the fields are u32 where nothing else is said.

- Type descriptor: address of `??_7type_info@@6B@`, a word 0, the decorated name (`.?AVbad_alloc@std@@`) and a 0.
- Complete object locator, whose address lies in the word before the function table: 1, offset, offset of the constructor
  displacement, RVAs of the type descriptor, the class hierarchy and itself.
- Class hierarchy: 0, attributes, number of bases (the class included), RVA of the array of their RVAs. A base: RVA of
  its type descriptor, number of bases below it, three displacements (0, -1, 0), attributes (0x40), RVA of its hierarchy.
- Throw record: attributes, RVA of the destructor, of the forward handler, and of the list of types: a count and RVAs. A
  type: properties, RVA of its descriptor, three displacements, size, RVA of the copy constructor (0: the bytes).
- FuncInfo of `__CxxFrameHandler3`, the handler data: 0x19930522, number of states, RVA of the states, number of `try`
  blocks, RVA of them, number of places, RVA of them, offset of a word in the frame that starts as -2, RVA of the
  exception specification, flags (1: only C++ exceptions). A state: the state after it, RVA of its cleanup. A `try`:
  first and last state, last state of its handlers, number and RVA of the handlers. A handler: adjectives (0x40 for
  `catch (...)`), RVA of the type, offset of the object, RVA of the code, offset of the frame. A place: RVA, state.
- Offsets in a frame count from rsp behind the prologue on x86-64, and from sp at the call on arm64.
- A cleanup gets the frame in rdx on x86-64; on both machines the callee-saved registers have the values of the
  function. A handler returns the address to go on at.
- `/GS`: the data of `__GSHandlerCheck` is an i32, the offset of the cookie in the frame with flags in the low bits (3 on
  x86-64: bit 0 for the search, 1 for the unwinding, 2 for an aligned frame, whose offset and alignment follow; 2 on
  arm64). For `_EH` it lies behind the RVA of FuncInfo, for `_SEH` behind the scope table. x86-64 keeps the cookie
  xor rsp (or the frame register). On arm64 `__security_push_cookie` takes 16 bytes of the stack and keeps sp minus the
  cookie at sp + 8; it and `__security_pop_cookie` change x16 and x17 only.
- Static locals: the guard is 0 before, -1 during, and the epoch after the construction. `_Init_global_epoch` and the
  thread's `_Init_thread_epoch` start as 0x80000000.

## 14. Frame data of i686

Sources: LLVM, llvm/lib/Target/X86/MCTargetDesc/X86WinCOFFTargetStreamer.cpp, lld/COFF/PDB.cpp,
llvm/include/llvm/DebugInfo/CodeView/CodeView.h (FrameData); the PDBs of link.exe read with `llvm-pdbutil dump --fpo`.

- An object has a subsection 0xf5 of `.debug$S` for each function: the RVA of the function (relocation DIR32NB), then
  records of 32 bytes: u32 offset in the function, u32 bytes to its end, u32 bytes of locals, u32 bytes of arguments,
  u32 0, u32 offset of the program in the string table of the object, u16 bytes left of the prolog, u16 bytes of saved
  registers, u32 flags (4: the first record of a function).
- A program is postfix text over `$eip`, `$esp`, `$ebp` and `$T0`: `^` reads memory, `=` stores, `.raSearch` is where the
  debugger finds the return address. The last record that covers an address counts.
- The PDB has the records of the image in one stream, by address, with an RVA as the first word and the offset of the
  program in `/names`. Its number is the tenth of the list of debug streams of DBI.
