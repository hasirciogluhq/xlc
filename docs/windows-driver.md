# Windows kernel-mode drivers

How a driver is written, built, signed, loaded and debugged. The target contract is section 10 of
docs/pc-windows-msvc/docs.md. The words MUST, MUST NOT, SHOULD and MAY are used as in RFC 2119.

## Design

What was missing at the start, and the form each part takes.

- **Unload.** `@fini` functions did not run when a loaded driver was unloaded. `GsDriverEntry` puts a
  routine of its own in front of the author's DriverUnload.
- **Sections.** `INIT` and `PAGE` code went into `.text`. The attribute `@section("NAME")`, which a
  global had on ELF, goes on a function too, and works in Windows objects. No new word: C
  (`__declspec(code_seg)`), Rust (`#[link_section]`) and Zig (`linksection`) name the section on the
  declaration as well. The compiler gives `NAME` no meaning; the PE linker knows `INIT`.
- **Failure.** Without a `panic` role a failed check ran an undefined instruction, which a handler of
  another driver may swallow. It is a fast fail now.
- **User memory.** `try` runs on the exception handling of the system when the program registers a
  `personality`. The kernel exports what it needs, so a driver needs no new form.
- **Imports.** A wrong name was found by Windows, which does not say which one. The linker checks the
  names against an export list, a `.def` file given as an input. The names of the kernel are not in
  the compiler: the list belongs to the library that declares the functions, and a new Windows needs no
  new compiler.
- **Objects.** `--kernel` holds an object to the code rules of a driver and marks it.
- **Kernel structures** are library code. test/e2e/driver/kernel is the package the tests use; it is
  written to move to xl-std.

Steps: the entry and the unload; sections; failure and `--kernel`; imports; the kernel package; the
drivers in the VM; this document for authors.
