# pc-windows-msvc tasks

The work items of plan.md. A task is checked when it has landed with its test. A task names
the repository when it is not xlc.

## Decisions

- [x] D1 target names
- [x] D2 own import tables generated from the system DLLs on the Windows CI runners
- [x] D3 SEH seam is the role `register(personality)`
- [x] D4 option names
- [x] D5 every default is MSVC's
- [x] D6 C++ exception interop is required
- [x] D7 a PDB is required
- [x] D8 done when every phase's exit test passes

## Phase 0. Docs first

- [ ] x64 UNWIND_INFO, UNWIND_CODE and RUNTIME_FUNCTION layouts
- [ ] `__C_specific_handler` scope table; EXCEPTION_RECORD, DISPATCHER_CONTEXT, RtlUnwindEx
- [ ] arm64 `.xdata` exception handler bit and handler data
- [ ] `@feat.00` bits; bigobj header; PE CheckSum algorithm
- [ ] Driver image rules: sections, HVCI, entry, CheckSum, FORCE_INTEGRITY
- [ ] Kernel stack size and floating point rules for drivers
- [ ] xwin and Microsoft sysroot layouts; which xwin version carries the WDK `km` libraries

## Phase 1. Sysroot and CRT modes

- [ ] `--sysroot DIR`: both layouts, arch directory names, newest version first
- [ ] Search order: `-L` and `/libpath:`, sysroot, own tables; LIB only without a sysroot
- [ ] `--crt=none|static|dynamic`; the old `--crt` removed from code, tests and docs
- [ ] Harness: `--sysroot` from XLC_WIN_CRT
- [ ] Test: the same bytes from the macOS, Linux and Windows legs
- [ ] xlang: `xl` fetches a sysroot and passes `--sysroot`

## Phase 2. x86-64 unwind data

- [ ] Unwind codes from the x86-64 prolog (push rbp, alloc, set_fp, saves)
- [ ] `.xdata` and `.pdata` in the COFF writer; ADDR32NB relocations
- [ ] Records for import thunks, boot stubs and `xl$chkstk`
- [ ] Probe contract of `__chkstk` (rax = size)
- [ ] Test: every record decodes (readobj on any host)
- [ ] Test: a C `__try` catches an exception raised across an xlang frame (Windows legs)

## Phase 3. SEH-based try and panics

- [ ] xlang: the `personality` role in the language docs and the closed role list
- [ ] Scope tables in `.xdata` for `try` and `defer`, x86-64
- [ ] The same for arm64 (handler bit, handler data)
- [ ] xl-std: the handler, the raise, the landing
- [ ] Remove the snapshot and pad table on Windows
- [ ] Test: try_panic, try_leave, defer tests on the Windows legs
- [ ] Test: C++ destructors run across a panic; C++ `catch (...)` stops it

## Phase 4. Image and object parity

- [ ] `/OPT:REF` section GC
- [ ] `/OPT:ICF`
- [ ] PE CheckSum
- [ ] `--subsystem=console|windows|native`; `WinMain` entry for windows
- [ ] `.res` input and the `.rsrc` section
- [ ] Debug directory: REPRO (CODEVIEW with phase 8)
- [ ] link.exe stack defaults once every frame is probed
- [ ] `@feat.00` read and write
- [ ] bigobj read and write
- [ ] `/EXPORT` with ordinal, rename and PRIVATE
- [ ] Comparison run against link.exe in CI; differences listed in docs.md section 4

## Phase 5. Own import tables and `--crt=ucrt`

- [ ] Harness command that generates the tables from the system DLLs
- [ ] Tables for kernel32, ntdll, user32, gdi32, advapi32, ws2_32, bcrypt, ucrtbase,
      api-ms-win-crt-*, ntoskrnl.exe, hal.dll, fltmgr.sys
- [ ] Imports resolved from the tables when no library defines them
- [ ] `--crt=ucrt` start code
- [ ] Test: printf, malloc, fopen with no sysroot, run on Windows

## Phase 6. Security features

- [ ] `/GS`: cookie, checks, load configuration fields
- [ ] `/guard:cf`: function table, checked indirect calls
- [ ] `/CETCOMPAT`
- [ ] Defaults per D5
- [ ] Test: load configuration matches link.exe; an overflow ends with fast fail

## Phase 7. Kernel-mode drivers

- [ ] `--kernel`: no `syscall`, frame limit, floating point rules, `/GS` on
- [ ] `--emit=driver`: NATIVE subsystem, entry, INIT and PAGE sections, no W+X, CheckSum
- [ ] `--integrity-check` (FORCE_INTEGRITY)
- [ ] Test: image fields (unit)
- [ ] Test: sample driver loads and unloads in a VM with memory integrity on (manual)
- [ ] xl-std: kernel profile (allocation, panic, no threads)
- [ ] xlang-docs: driver guide

## Phase 8. CodeView and PDB

- [ ] docs/plan.md step 9

## Phase 9. i686

- [ ] xlang: stdcall, fastcall, thiscall forms
- [ ] Decorated C names (`_f@N`, `@f@N`)
- [ ] SEH through FS:[0]; SAFESEH table
- [ ] i686 drivers

## Phase 10. C++ exception interop

- [ ] Panic as a C++ exception (ThrowInfo, catchable types)
- [ ] Catch C++ exceptions by type (`__CxxFrameHandler4` tables)
