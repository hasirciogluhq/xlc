# pc-windows-msvc

The Windows MSVC targets of xlc: `x86_64-pc-windows-msvc`, `aarch64-pc-windows-msvc` and
`i686-pc-windows-msvc`. The folder is named after the part of the triple the three share.

## Goal

- xlc MUST build for these targets what the MSVC toolchain (cl.exe and link.exe) builds:
  objects, programs, DLLs, static and import libraries, and kernel-mode drivers (`.sys`).
- "The same as MSVC" means the same ABI, the same object and image format, the same exception
  handling, the same debug information and the same image checks. docs.md defines each point.
  It does not mean the same machine code: no two compilers emit the same instructions, and
  two MSVC versions do not either.
- xlc MUST cross-compile. The same inputs and the same sysroot MUST give the same bytes on every
  host (macOS, Linux, Windows; x86-64 and arm64). No Windows, no Visual Studio, no Windows SDK
  and no host tool is needed to compile or link.
- A Windows sysroot (CRT, SDK and WDK libraries) is an input, given with `--sysroot`. A program
  that needs no static CRT needs no sysroot at all.

## Documents

- docs.md: the target contract. What is the same as MSVC, what xlc has today, and what is
  missing, per area, and the decisions taken.
- layouts.md: the file layouts, numbers and directories the code is written from, with their sources.

## Related

- docs/codegen.md: "Windows arm64", "x86-64 and i686" (the code generators as they are).
- docs/linker.md: "PE executables and DLLs" (the PE linker as it is).
- docs/plan.md: the plan of the repository. This target is its step "The Windows MSVC targets".
