# The pc-windows-msvc target contract

Each area states the contract (what MUST match MSVC), what xlc has today, and what is missing.
The words MUST, MUST NOT, SHOULD and MAY are used as in RFC 2119.

Sources:
- PE Format: https://learn.microsoft.com/en-us/windows/win32/debug/pe-format
- x64 ABI: https://learn.microsoft.com/en-us/cpp/build/x64-software-conventions
- x64 exception handling: https://learn.microsoft.com/en-us/cpp/build/exception-handling-x64
- ARM64 ABI: https://learn.microsoft.com/en-us/cpp/build/arm64-windows-abi-conventions
- ARM64 exception handling: https://learn.microsoft.com/en-us/cpp/build/arm64-exception-handling
- x86 conventions: https://learn.microsoft.com/en-us/cpp/cpp/argument-passing-and-naming-conventions
- CRT library features: https://learn.microsoft.com/en-us/cpp/c-runtime-library/crt-library-features
- Kernel-mode drivers: https://learn.microsoft.com/en-us/windows-hardware/drivers/kernel/

Before code for an area is written, its numbers, layouts and error behavior MUST be read from
these sources and recorded in layouts.md, docs/codegen.md or docs/linker.md. Nothing is guessed.

## 1. Hosts and reproducibility

- Contract: one xlc binary on any supported host builds every pc-windows-msvc target. The same
  sources, options and sysroot give the same bytes on every host and with every `-j N`.
- Today: true for objects, programs and DLLs. The linker writes the time stamp as a hash of the
  image (`/Brepro`).
- Test: every CI host builds the compiler for the three targets as an object and as a program, and a DLL with its
  import library, and the job `consensus` compares the digests (docs/harness.md, "digests"). PDB files are left out:
  they hold the paths of the host.

## 2. ABI

- Contract:
  - x86-64: the Microsoft x64 convention (rcx, rdx, r8, r9 or xmm0-3 by position, 32 bytes of
    shadow space, rbx, rbp, rdi, rsi, r12-r15 and xmm6-15 callee-saved, no red zone, aggregates
    of 1, 2, 4 or 8 bytes in a register, others by reference to a copy). `__vectorcall` MAY come
    later.
  - arm64: AAPCS64 with the Microsoft changes (x18 reserved, variadic calls without FP
    registers, x29 always a frame record).
  - i686: cdecl, stdcall, fastcall and thiscall; C names decorated as cl.exe does (`_f`,
    `_f@N`, `@f@N`).
  - `@repr(c)` layout as cl.exe: scalars aligned to their size (an i64 in a struct is 8-aligned
    on i686, unlike SysV i386), `long` is 32 bits (LLP64) for bindings, `long double` is f64.
- Today: x86-64 Win64 C and arm64 are done for calls into and out of C. An x86-64
  function saves the xmm6-15 its float locals use as 16 bytes each, and one with a `try` saves all
  of them; the i686 selector writes only xmm0 and xmm1. i686 has cdecl, stdcall, fastcall and thiscall, in both
  directions and through pointers (docs/codegen.md, "Conventions of Windows on i686"; test/e2e/win_conventions.xl).
- Missing: `vectorcall`, if a library needs it.

## 3. Objects (COFF)

- Contract: link.exe and lld-link accept every object xlc writes; xlc reads every object and
  archive cl.exe, lib.exe and link.exe write, except `/GL` objects (they hold MSVC's own IR and
  no other tool can read them).
- Today: COFF writer for the three machines; regular and NRELOC_OVFL relocations; `/bigobj` objects are
  read, and written when an object has more sections than 16 bits can number; `@feat.00` in every object; COMDAT; weak externals; `.drectve`; `.pdata` in the order of the code (LNK1223 otherwise); the reader takes
  short imports and the directives `/DEFAULTLIB`, `/NODEFAULTLIB`, `/ALTERNATENAME`, `/INCLUDE`,
  `/EXPORT` in every form, `/MERGE`, `/SECTION`, `/STACK`, `/HEAP`, `/ENTRY`, `/RELEASE` and
  `/MANIFESTDEPENDENCY` (docs/linker.md).

## 4. Images (PE)

- Contract: for the same objects and libraries, the image has the sections, directories,
  header fields and flags link.exe writes for the matching options. Section order and padding
  MAY differ where the loader does not care; every difference is listed here.
- Today: programs and DLLs for the three machines; imports written without import libraries;
  exports; `/OPT:REF` and `/OPT:ICF`, on by default without -g; base relocations; TLS; load configuration; `.pdata` and `.xdata` copied; the import
  library of a DLL; resources from `.res` files; manifests, embedded with `/MANIFESTINPUT` merged in, or next to the image; the CODEVIEW (with -g) and REPRO entries
  of the debug directory, and with `/CETCOMPAT` the one of the further DLL characteristics (type 20).
- The entry of a program with the C runtime is `mainCRTStartup` under every subsystem, because `@entry`
  defines the C `main`. `--link-arg /entry:WinMainCRTStartup` starts a `WinMain` of a C object.
- Missing: the subsystem EFI_APPLICATION.
- Differences:
  - A merged manifest says what mt.exe would write, but names each namespace with `xmlns` and no prefix. An attribute
    with a prefix and a CDATA section are errors.
  - `/MERGE` leaves `.tls`, `.fptable` and `.pdata` alone.
  - The stack without `/STACK`: 8 MiB reserved, as on the other systems, not 1 MiB.
  - The linker version is 14.0, not the one of a Visual Studio.
  - The debug directory has the REPRO entry (type 16), as link.exe writes with `/Brepro`, and not VC_FEATURE and
    POGO (types 12 and 13), which only describe the build.
  - The guard function table has more functions: every one whose address an object without `.gfids` takes. The guard
    flags leave out delay-loaded imports and export suppression, which xlc does not write.
  - No volatile metadata (`VolatileMetadataPointer` is 0). Only the x64 emulation of Windows on Arm reads it.
  - A name that two libraries define comes from the first of them on the command line. link.exe looks first in the
    library whose member asked for it (https://learn.microsoft.com/en-us/cpp/build/reference/link-input-files), so a few
    functions of the static C runtime are another copy of the same function.

## 5. Unwind data and exceptions

- Contract:
  - Every function that is not a leaf has unwind data (x86-64 UNWIND_INFO in `.xdata` and a
    RUNTIME_FUNCTION in `.pdata`; arm64 `.xdata` records and `.pdata`). Debuggers, WER,
    `RtlVirtualUnwind`, ETW and every exception crossing a frame depend on it.
  - `try`/`catch` and panics use the system's exception machinery (SEH): a panic is raised with
    `RaiseException`, a frame with a `try` or a `defer` names a language-specific handler in its
    unwind data, and `RtlUnwindEx` runs the cleanups. C++ frames between a raise and its catch
    run their destructors.
  - A panic MUST NOT pass a frame that cannot be unwound.
  - Stack probes call `__chkstk` with MSVC's register contract (x86-64 rax = size; arm64
    x15 = size / 16).
- Today:
  - arm64 and x86-64: `.xdata` and `.pdata` for every function that is not a leaf, the boot stubs
    included, with the saved registers (docs/codegen.md, "Unwind data"). i686 has no such tables.
  - `try` keeps a snapshot of the callee-saved registers and a (function, pad) table; the
    stdlib's own unwinder walks the frame-pointer chain (docs/codegen.md, "try"). It does not
    see C++ or system frames and the system does not see it.
  - In a program that registers a `personality`, `try`, `defer` and panics run on SEH (docs/codegen.md, "Unwind data"):
    through the unwind data on x86-64 and arm64, through the chain at FS:[0] on i686. A foreign exception runs the cleanups of xlang frames
    and is caught by `catch` only when the personality takes it. xl-std registers one on x86-64 and
    arm64, where a panic is a C++ exception; its programs for i686 keep the snapshot.
  - C++ exceptions both ways, with no part in the compiler: a C++ exception is an SEH exception (code
    0xE06D7363) whose parameters name the object and a ThrowInfo with its types. The personality of the
    program finds the type by name, and destroys the object when the target frame is unwound; a raise with
    the same record is caught by C++ by type. The personality of an xlang frame is its own, so xlang needs no
    `__CxxFrameHandler4` tables. A panic SHOULD be raised this way: a C++ frame of /EHs or /EHsc runs its
    destructors only for a C++ exception. test/e2e/win_cxx_exception.xl has all of it.
  - Every target probes a large frame with code of its own: x86-64 in `xl$chkstk`, arm64 and i686 behind the
    function (docs/codegen.md, "Stack probes").
- Missing:
  - The `personality` of xl-std for i686 (xl-std repository); test/e2e/win_cxx_exception.xl has one.
  - The role in the language docs (xlang-docs repository).

## 6. Security features

- Contract: the options link.exe and cl.exe turn on by default give the same image flags and
  tables: `/DYNAMICBASE`, `/HIGHENTROPYVA`, `/NXCOMPAT`, `/GS` (security cookie and checks),
  `/guard:cf` (function table, check calls), `/CETCOMPAT` (shadow stack flag), `/SAFESEH` on
  i686.
- Today: DYNAMIC_BASE, NX_COMPAT, HIGH_ENTROPY_VA; `/SAFESEH` on i686, on by default, with NO_SEH for an
  image without handlers; the personality of a program is in the table. `--guard=cf` (default `off`, as in cl.exe) checks the target of each call of xlang code
  through a pointer, a vtable or an interface (docs/codegen.md, "Calls through a function value") and links with
  `/guard:cf`: the tables, so that the checked calls of C objects and of Windows accept the functions of xlang.
  `--link-arg /guard:cf` gives the tables alone. Without `--crt` the linker makes the load configuration
  (layouts.md, section 8). The tables are compared with those of lld-link. test/e2e/win_guard.xl calls code that is
  no target; Windows refuses the call, Wine does not check.
- `--gs=on|off`, on by default as `/GS` is, for programs and DLLs: a function that takes the address of a local array
  checks the stack cookie of the image before it returns (docs/codegen.md, "Stack cookie"). test/e2e/win_cookie.xl
  has a write past the end of an array; a fast fail ends it, in Wine too.
- Differences from `/GS`:
  - On arm64 the temporaries of an expression lie between the arrays and the cookie.
  - A parameter that the caller holds in its frame is not copied into the frame of the function.
  - No handler checks the cookie of a frame that an exception leaves (`__GSHandlerCheck`).
- Difference: an object of xlc does not list the functions whose address it takes (`.gfids$y`), so the table has
  every function that a relocation of it names, as for an object of a compiler without `/guard:cf`.
  The functions of an object are one section, so they do not start at a multiple of 16 bytes as those of cl.exe
  do. Windows takes calls to them.
- `--cet=on|off` (default `off`, as in link.exe) for programs, DLLs and drivers of x86-64, the one CPU of Windows with
  shadow stacks: it links with `/CETCOMPAT`, and Windows then ends the program at a return to another address than the
  call left. A `try` with a `personality` is unwound by Windows, which moves the shadow stack back. One without it
  does that itself (docs/codegen.md, "try"), in every x86-64 image, so link.exe MAY set the flag too. Windows Server
  2025 lets a return go on whose address lies deeper in the shadow stack, so it would forgive a `try` that does not.
  The windows-2025 and windows-2022 runners run such programs with a shadow stack: panics, C and C++ exceptions through
  xlang frames, and xl-std with threads are checked there.
- A template of `__builtin_asm` that changes stacks or leaves frames has to keep the shadow stack right itself:
  `rdsspq` and `incsspq` are instructions of the assembler.
- Not tried: `--cet=on` for a driver in a kernel with shadow stacks.

## 7. Debug information

- Contract: `-g1` and `-g2` write CodeView into the objects and a PDB next to the image that
  Visual Studio, WinDbg and cdb read.
- Required: the target is not done without the PDB.
- Today: xlc writes both (docs/linker.md), and the PDB holds the types and symbols of C and C++
  objects too, `/Zi` and `/Yu` ones included; cdb reads them in the e2e tests on Windows x86-64.
- Today, with link.exe: it takes the debug information of an x64 and an arm64 object of xlc, and
  cdb shows the lines and the variables from the PDB it writes.
- `/NATVIS` and `/SOURCELINK` put their files into the PDB. The streams are compared with those of lld-link; no
  debugger of Microsoft has read them yet.
- Each object names the SHA-256 of its source files, the directory, the compiler and the source (S_BUILDINFO), and with
  `--emit=obj` its own path (S_OBJNAME). Checked with the readers of LLVM; no debugger of Microsoft has read them yet.
- Differences from cl.exe:
  - The command line in S_BUILDINFO is empty.
  - An object that xlc makes only to link it has no S_OBJNAME.
  - An object of `--incremental` names the hash of its own module only, because it stays when another file changes.
- Differences to the PDB of link.exe: no modules for import libraries and for the `.exp` file, no public names for the
  import tables, no `/TMCache` and `/UDTSRCLINEUNDONE` stream, no environment block (S_ENVBLOCK, which holds the
  directory and the command line), another count of COFF groups in the module of the linker.
- i686 has no unwind tables, so its objects carry frame data, and the linker gathers that of every object, those of cl.exe
  included (layouts.md, section 14).

## 8. C runtime

- Contract: `--crt=MODE` picks what cl.exe `/MT`, `/MD` or no CRT would link.
  - `none` (default): xlc's own `mainCRTStartup`, `_DllMainCRTStartup` or driver entry; imports
    only what the program names. No sysroot needed.
  - `static`: libcmt, libvcruntime, libucrt (`/MT`). Needs a sysroot.
  - `dynamic`: msvcrt, vcruntime, ucrt import libraries (`/MD`); the image imports
    vcruntime140.dll and the api-ms-win-crt-* sets. Needs a sysroot.
  - `ucrt`: the Universal CRT of the OS (ucrtbase.dll, part of Windows 10 and later) through
    xlc's own import tables, with xlc's own start code. No sysroot needed.
- Today: all four, for programs and DLLs of every CPU.
- C++ with `ucrt`: ucrtbase.dll exports the exceptions and the run-time types. What Microsoft ships
  as static code only, xlc has written anew (src/link/crt), and a part gets into the image when an object needs it:
  `operator new` and `delete` with `std::bad_alloc`, `type_info`, static locals (`_Init_thread_*`), the constructors and
  destructors of arrays, `thread_local` variables with a constructor or destructor, `atexit` of a DLL, and the cookie
  of `/GS` with its handlers; on i686 also the starts and ends of functions that exceptions pass, and the conversions
  between floats and 64-bit integers. So cl.exe and clang-cl objects link with their default options.
- The C++ standard library (msvcp140.dll, libcpmt) comes from a sysroot.
- The Microsoft CRT libraries MUST NOT be shipped with xlc (license). They come from the
  sysroot only.

## 9. Sysroot

- Contract:
  - `--sysroot DIR` names the Windows libraries. xlc accepts two layouts:
    - xwin splat: `crt/lib/<arch>`, `sdk/lib/um/<arch>`, `sdk/lib/ucrt/<arch>`, and
      `sdk/lib/km/<arch>` for drivers;
    - the Microsoft layout: `VC/Tools/MSVC/<ver>/lib/<arch>` and
      `Windows Kits/10/Lib/<ver>/{um,ucrt,km}/<arch>`, newest version first.
    `<arch>` is `x64`, `arm64` or `x86`. A library is found by name with case ignored.
  - Search order: `/libpath:` and `-L` directories, then the sysroot, then xlc's own import
    tables (below). `LIB` is read only when no `--sysroot` is given, so a sysroot build does
    not depend on the environment.
  - xlc MUST NOT fetch a sysroot: the network and caches belong to the `xl` tool (CLAUDE.md,
    "Scope"). `xl` fetches one as xwin does (the Visual Studio manifest, the CRT, SDK and WDK
    packages, after the user accepts Microsoft's license), keeps it in its cache and passes
    `--sysroot`.
  - Own import tables: xlc carries the export lists (name, ordinal, code or data) of the system
    DLLs: kernel32, ntdll, user32, gdi32, advapi32, ws2_32, bcrypt, ucrtbase and the
    api-ms-win-crt-* sets, and for drivers ntoskrnl.exe, hal.dll, fltmgr.sys. With them a
    `none` or `ucrt` program, and a driver, links with no sysroot. The lists are generated from
    the DLLs themselves on the Windows CI runners (section 12).
- Today: the search order above with both layouts; the e2e harness reads XLC_WIN_CRT (an xwin
  splat).
- Today: the tables of the DLLs above, of Windows Server 2025 (x86-64, i686) and Windows 11 (arm64). They hold names, not
  ordinals. A name that only a newer Windows has needs the import library.
- With `--crt=ucrt` a name comes from the api-ms-win-crt-* set that has it, as with the ucrt.lib of the SDK, and from
  ucrtbase.dll when none has.

## 10. Kernel-mode drivers

- Contract: xlc builds a `.sys` that loads on Windows 10 and 11 (x86-64 and arm64; i686 on
  Windows 10 only), passes the checks of the loader and of HVCI (memory integrity), and can be
  test-signed or attestation-signed.
  - Options: `--emit=driver` (link.exe `/DRIVER`) and `--kernel` (cl.exe `/kernel`) for the
    code (section 12).
  - Code under `--kernel`: no `syscall` builtin (an error), no user-mode CRT, no implicit
    floating point state use beyond what the floating point rules for drivers allow, every frame
    probed and a frame larger than a limit refused (kernel stacks are small; the limit is
    recorded from the WDK documentation before it is coded).
  - Image: subsystem NATIVE, the driver entry (`GsDriverEntry`: run the `@init` functions, call
    the `@entry` function with the DRIVER_OBJECT and the registry path), imports of
    ntoskrnl.exe and hal.dll, `INIT` discardable and `PAGE` pageable sections, no section both
    writable and executable, section alignment of a page, a correct CheckSum, FORCE_INTEGRITY
    when `--integrity-check` is given.
  - Signing is not xlc's job. The image MUST be stable so that its Authenticode hash is the same
    on every host; `xl` MAY wrap a signing tool.
  - The kernel stdlib (allocation with ExAllocatePool2, panic as KeBugCheckEx or a status, no
    threads of its own) is xl-std's work; xlc only provides the target and the roles.
- Today: `--emit=driver` for x86-64, arm64 and i686 with the entry, the unload routine, the image fields, the
  CheckSum, `--integrity-check`, `INIT` and `PAGE` sections (`@section`, also of C objects), `--kernel` for
  objects and the checks of the code (docs/codegen.md, "Windows arm64"). A driver built on
  Linux loads, runs and unloads under Wine, and `MapFileAndCheckSum` gives the CheckSum the image holds.
  The drivers of test/e2e/driver load, run and unload on Windows 11 x64, Windows Server 2025 and Windows 11 arm64 (the
  harness command `vm`), with and without `--guard=cf`; the i686 ones in a 32-bit prefix of Wine.
- `/GS`: xlang code in the kernel has no cookies, so the entry sets none. The cookie of linked C objects is library code
  (docs/windows-driver.md, "C objects").
- Not tried: an i686 driver on a 32-bit Windows 10, and control flow guard in a kernel that enforces it (HVCI).

## 11. How "the same as MSVC" is checked

- Unit tests (any host): objects and images read back field by field; known-good bytes for small
  inputs; the PDB read back with a reader in the tests.
- Comparison runs (CI, Windows legs with Visual Studio): the same objects linked by link.exe and
  by xlc for the three machines (tools/harness/src/testing/e2e/cases/link-exe.ts). The harness reads headers, sections,
  directories, imports, exports, load configuration, TLS, base relocations, unwind info and the PDB of both, without
  addresses. Every difference is fixed or listed in sections 4 and 7; one that is not listed fails the test. MSVC objects and libraries (the CRT, a C++
  library with exceptions) linked by xlc and run. xlc objects linked by link.exe and run.
- Run tests: the e2e suite on windows-amd64 and windows-11-arm; i686 on Windows x64.
- Drivers: a test driver loaded in a Windows VM with test signing (QEMU or Hyper-V), run outside
  the per-commit CI; per commit only the image checks run.

## 12. Decisions

- There is no `-windows-gnu` target; a `mingw` triple keeps meaning this target.
- xlc's own import tables are generated, not copied: a harness command run on the Windows CI runners
  reads the export tables of the system DLLs, ntoskrnl.exe, hal.dll and fltmgr.sys and writes them as
  xlang source under src/link/dlls. The tables are committed, a unit test checks their shape, and the command
  runs again when a Windows release adds exports. mingw-w64 `.def` files are not used.
- The SEH seam is a role `register(personality)`, added to the language docs and the closed role list in
  the xlang repository first. Its function has the signature of an EXCEPTION_ROUTINE; the compiler names
  it in the unwind data of every frame with a `try` or a `defer` and knows nothing else of it. A raise
  goes through the `panic` role; `unwind` is not needed beside it. The snapshot and the (function, pad) table go away on
  Windows; other systems keep them.
- Options: `--sysroot DIR`; `--crt=none|static|dynamic|ucrt` (default `none`); `--subsystem=console|windows|native` (default `console`, `native` for a driver);
  `--emit=driver`; `--kernel`; `--gs=on|off`; `--guard=cf|off`; `--cet=on|off`; `--safeseh=on|off`
  (i686); `--integrity-check`.
- Every default is the default of cl.exe and link.exe, and follows MSVC when MSVC changes it.
- C++ exception interop and the PDB are part of the target, not optional.
- The target is done when the checks of section 11 pass; until then this file lists every difference from
  MSVC.
