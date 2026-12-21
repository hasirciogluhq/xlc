# pc-windows-msvc plan

The road map to the contract of docs.md. Decided with the user on 2026-12-21. The phases are
in the order they are built; each lands with the tests that fail without it, keeps the
self-host fixpoint, and updates docs.md, docs/codegen.md and docs/linker.md. Estimates are
working days and only a guide.

## Decisions

- D1 (taken): the targets stay `x86_64-pc-windows-msvc`, `aarch64-pc-windows-msvc` and
  `i686-pc-windows-msvc`. There is no `-windows-gnu` target; a `mingw` triple keeps meaning
  this target.
- D2 (open): where xlc's own import tables come from. Proposed: a harness command run on the
  Windows CI runners reads the export tables of the system DLLs (and of ntoskrnl.exe and
  hal.dll) and writes them as xlang source under src/link/; the tables are committed and a unit
  test checks their shape. The alternative is the mingw-w64 `.def` files (license to check).
- D3 (open): the shape of the SEH seam. Proposed: a new role `register(personality)` whose
  function has the signature of an EXCEPTION_ROUTINE; the compiler names it in the unwind data
  of every frame with a `try` or a `defer`, and a raise goes through the existing `panic` and
  `unwind` roles. Needs the xlang repository first (roles, docs).
- D4 (open): option names. Proposed: `--sysroot DIR`, `--crt=none|static|dynamic|ucrt`,
  `--subsystem=console|windows|native`, `--emit=driver`, `--kernel`, `--gs`, `--guard=cf`,
  `--cet`. No compatibility with the current `--crt` (no backward compatibility before v1).
- D5 (open): which security options are on by default. Proposed: the link.exe defaults once
  all of phase 6 exists.
- D6 (open): C++ exception interop (phase 10). Proposed: later, only when a user needs it.

## Phase 0. Docs first (2 days)

- Record in docs.md and docs/codegen.md, from the sources, before any code: the x64
  UNWIND_INFO and UNWIND_CODE layouts; the scope table of `__C_specific_handler`; the
  EXCEPTION_RECORD, DISPATCHER_CONTEXT and the `RtlUnwindEx` contract; `@feat.00` bits; the
  bigobj header; the CheckSum algorithm; the driver image rules (sections, HVCI); the kernel
  stack size and the floating point rules for drivers; the xwin and Microsoft sysroot layouts.
- Exit: every number the later phases use is written down with its source.

## Phase 1. Sysroot and CRT modes (3 days)

- `--sysroot` with both layouts and the search order of docs.md section 9; `LIB` only without
  a sysroot.
- `--crt=none|static|dynamic` (`ucrt` comes in phase 5). `dynamic` links msvcrt.lib,
  vcruntime.lib and ucrt.lib.
- The e2e harness passes `--sysroot` instead of building LIB from XLC_WIN_CRT.
- `xl` (xlang repository, not here): fetches a sysroot and passes it.
- Exit: the same program built with `--crt=static` and `--crt=dynamic` on the macOS, Linux and
  Windows legs gives the same bytes on all three, and runs on Windows.

## Phase 2. x86-64 unwind data (3 days)

- UNWIND_INFO and RUNTIME_FUNCTION for every generated function, the import thunks and the boot
  stubs (push rbp, the frame allocation, set_fp; the saves of callee-saved registers).
- Probes follow the `__chkstk` contract (rax = size); `xl$chkstk` gets its own unwind data.
- Lands before docs/plan.md step 6, which can then walk the stack with `RtlVirtualUnwind`.
- Exit: `llvm-readobj --unwind` and `dumpbin /unwindinfo` decode every record; a C peer
  raises an exception from a callback that an xlang function called, and a `__try` in C above
  the xlang frame catches it (Windows legs).

## Phase 3. SEH-based try and panics, x86-64 and arm64 (8 days)

- After D3: scope tables in `.xdata` for every function with a `try` or a `defer`; the
  language-specific handler in the stdlib (xl-std repository); a panic raises a software
  exception with an xlang code; `RtlUnwindEx` runs the defers and lands at the catch.
- The snapshot and the (function, pad) table go away on Windows. Other OSes keep them.
- Exit: try_panic, try_leave and the defer tests pass on the Windows legs; a C++ frame between
  the raise and the catch runs its destructors; a C++ `catch (...)` stops a panic.

## Phase 4. Image and object parity (6 days)

- `/OPT:REF` section GC and `/OPT:ICF`; the CheckSum; subsystems console, windows (with
  `WinMain`) and native; `.res` input and `.rsrc`; the debug directory (REPRO now, CODEVIEW
  with docs/plan.md step 9); the link.exe stack defaults; `@feat.00`; bigobj read and write;
  the other `/EXPORT` forms.
- Exit: the comparison run of docs.md section 11 shows no difference that section 4 does not
  list, for the e2e programs and the xlc image.

## Phase 5. Own import tables and `--crt=ucrt` (5 days)

- After D2: the tables of docs.md section 9; an import names its DLL from them when no
  library defines it; `--crt=ucrt` links ucrtbase through the api-ms-win-crt-* sets with xlc's
  own start code.
- Exit: a C-calling program (printf, malloc, fopen) builds with no sysroot on every host and
  runs on Windows 10 and 11.

## Phase 6. Security features (6 days)

- `/GS` (cookie in the load configuration, checks in frames with arrays), `/guard:cf` (the
  function table, checked indirect calls), `/CETCOMPAT`, then the defaults of D5.
- Exit: `dumpbin /loadconfig` shows the same fields as link.exe for the same options; a test
  overflows a buffer and the process ends with the fast-fail code.

## Phase 7. Kernel-mode drivers, x86-64 and arm64 (10 days)

- `--kernel` code rules and `--emit=driver` images (docs.md section 10); the driver entry; the
  ntoskrnl.exe and hal.dll tables of phase 5, or the sysroot's `km` libraries.
- The kernel stdlib profile (xl-std repository) and the driver docs (xlang-docs) follow.
- Exit: unit tests check the image fields; a sample driver (DriverEntry, an unload routine, a
  DbgPrint) is test-signed and loads and unloads in a Windows VM with memory integrity on
  (outside the per-commit CI).

## Phase 8. CodeView and PDB

- docs/plan.md step 9, unchanged. Exit there.

## Phase 9. i686 (8 days)

- The language forms for stdcall, fastcall and thiscall (xlang repository first); decorated C
  names; SEH through the FS:[0] chain; the SAFESEH table; i686 drivers last.
- Exit: the e2e suite on Windows x64 for i686 with SEH; a stdcall WndProc callback.

## Phase 10. C++ exception interop (optional, 12 days)

- After D6: raise a panic as a C++ exception (ThrowInfo, catchable types) and catch C++
  exceptions by type (`__CxxFrameHandler4` tables).
- Exit: an xlang `catch` gets a `std::exception` thrown in C++, and C++ catches an xlang panic
  by its type.

## Order with docs/plan.md

Phase 2 lands before step 6 of docs/plan.md; phase 8 is its step 9. The other phases are
independent of docs/plan.md and MAY run beside it.
