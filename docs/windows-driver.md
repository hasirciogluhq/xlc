# Windows kernel-mode drivers

How a driver is written, built, signed, loaded and debugged. xlc builds drivers for x86-64, arm64 and i686 on
every host; the package below needs Windows 10 2004 or later. The target contract is section 10 of
docs/pc-windows-msvc/docs.md. The words MUST, MUST NOT, SHOULD and MAY are used as in RFC 2119.

## A driver

```
from "kernel" import DriverObject, UnicodeString, Status, STATUS_SUCCESS, log

export(stdcall) fn unload(driver: *DriverObject) {
    log("goodbye")
}

@entry fn driverEntry(driver: *DriverObject, registryPath: *UnicodeString) -> Status {
    driver.unload = unload
    log("loaded")
    return STATUS_SUCCESS
}
```

`kernel` is library code, and the compiler knows none of it: test/e2e/driver/kernel has the structures
with their offsets asserted, the roles below, devices, locks, events, timers, threads and memory of the
calling process. It is written to move to xl-std. test/e2e/driver holds a driver for each part:

- hello.xl: the one above.
- device.xl with client.xl: a device, its link, requests with buffers of any size, addresses of the caller.
- work.xl: a system thread, a timer with a deferred routine, a spin lock, `INIT` and `PAGE`.
- fail.xl: a driver that refuses to start. panic.xl: a driver with a bug.
- mixed.xl with mixed.c: a C object in a driver.

## The entry and the end

- `@entry` takes the driver object and the registry path, two pointers of any type, and returns the status, an
  `i32`. It MAY take nothing. Another form is E0752.
- Order: the `@init` functions, then the entry. A negative status runs the `@fini` functions, and Windows
  unloads the image.
- A driver that sets no `unload` cannot be unloaded. One that sets it gets its routine called first, then the
  `@fini` functions. The compiler does that; the author does nothing for it.
- Everything the driver started MUST have ended when `unload` returns: timers, deferred routines, threads,
  devices and links.

- What the kernel calls is `export(stdcall)`, and a function of the kernel is declared with the convention it has on i686:
  `stdcall` for nearly all, `fastcall` for a few (IofCompleteRequest), `c` for the ones with `...`. On x86-64 and arm64
  each is the convention of C.

## Failure

- A panic, a failed bounds check or an `assert` goes to the role `panic`. The package prints the message and calls
  KeBugCheckEx with PANIC_BUG_CHECK (0xe0584c00); the first parameter is the address of the message. No `try`
  catches it. A driver MAY register another `panic`.
- Without a `panic` role the check is a fast fail (`int 0x29`, `brk 0xf003`): bug check 0x139,
  parameter 7.
- `new` needs the role `alloc`, `delete` the role `free`; the build says which one is missing. The package gives
  zeroed non-paged pool. `new` without memory is a panic. Where a program can ask for memory, use
  `poolAlloc` and answer nil with STATUS_INSUFFICIENT_RESOURCES.

## Sections

- `@section("PAGE") fn` is pageable code. It MUST run at IRQL below DISPATCH_LEVEL: no deferred routine,
  nothing under a spin lock.
- `@section("INIT") fn` is gone after the load. Only the entry and `@init` functions MAY call it. Its address
  is invalid later.
- A section holds code or data, not both. A section is never both writable and executable, as memory
  integrity (HVCI) demands.
- The names are the same in C: `#pragma code_seg("PAGE")`. The compiler gives them no meaning, only the linker
  knows `INIT`.

## Rules the compiler keeps

- A frame over 12288 bytes, AVX, `syscall`, a thread-local and an import from a user-mode library are errors.
- SSE is used as on every x86-64 Windows. x87, MMX and AVX are not. Nothing is kept below the stack pointer.
- On i686 only code with `f32` and `f64` uses SSE and x87. The kernel does not save them there: such code MUST run between
  KeSaveExtendedProcessorState and KeRestoreExtendedProcessorState.
- Every function has unwind data, sorted over all sections, so that the kernel can walk the stack. On i686 the image lists
  the handlers instead (/SAFESEH).
- `--guard=cf` checks the target of each call through a pointer and lists the functions whose address is taken. Windows
  puts its own check in when control flow guard runs in its kernel, which takes memory integrity (HVCI); else the
  check passes everything.

## Memory of the calling process

An address of a caller can be wrong, and can become wrong while it is used. `copyFromUser` and `copyToUser`
of the package check it, copy, and return the status of the exception. They use `try` with the role
`personality`, which puts `try` on the exception handling of Windows (docs/codegen.md). A driver MAY write
such a `try` itself:

- Only the access belongs in it. Copy once and check the copy, not the original.
- It catches error statuses. A bad address of the kernel, or an access at DISPATCH_LEVEL, is a bug check
  before any handler runs.

## Imports

- A function is declared with the file that has it: `@library("ntoskrnl.exe") declare fn ...`. Data is the
  same: `@library("ntoskrnl.exe") declare global NtBuildNumber: u32`.
- An export list, a `.def` file given as an input, makes a wrong name an error of the build, with the name that
  was meant. `NAME @N NONAME` in it is imported by ordinal. The package has lists of ntoskrnl.exe, hal.dll
  and fltmgr.sys. Without a list, Windows refuses to load the driver and does not name the function.
- `--sysroot DIR` gives the `km` libraries of the WDK instead.

## C objects

- Build with `/kernel`; xlang objects for a C driver with `--kernel`.
- `/GS` is on in cl and clang-cl. `import "kernel/cookie"` gives these objects the cookie: its value is made in an
  `@init` function, and a broken frame is a fast fail (bug check 0x139, parameter 2). C code MUST NOT be called
  from an `@init` function then.
- xlang code has no cookies. Its writes to arrays and slices are checked before they happen; a write through a raw
  pointer is not.

## Build, sign, load

```
xlc hello.xl kernel/ntoskrnl.def --emit=driver --target x86_64-pc-windows-msvc -O3 -g -o hello.sys
osslsigncode sign -h sha256 -certs test.crt -key test.key -in hello.sys -out hello-signed.sys
```

- `-g` writes hello.pdb beside the driver. `--integrity-check` asks Windows to check the signature at the load,
  which some callbacks of the kernel demand.
- Signing changes the file, so it comes last. signtool does the same on Windows.
- A test machine takes a test signature after `bcdedit /set testsigning on` and a restart; Secure Boot MUST be
  off. Other machines need a signature from Microsoft (attestation or WHQL).

```
sc create hello type= kernel start= demand binPath= C:\drivers\hello.sys
sc start hello
sc stop hello
sc delete hello
```

## Debug

- `log` prints with DbgPrintEx: WinDbg shows it, and a debug print monitor on the machine itself.
- WinDbg takes the PDB: `.sympath+ DIR`, `.reload /f hello.sys`, then names and source lines.
- After a bug check, `!analyze -v` shows the stack. For PANIC_BUG_CHECK, `da` on the first parameter shows the message.
- `poolmon` shows the pool of the package under the tag `Xlng`.

## Tests

- `e2e driver` builds every driver of test/e2e/driver for every CPU and reads the images back, on any host.
- `vm` loads them in the Windows machine that `zwin` drives, `vm --here` in the Windows it runs on (docs/harness.md). CI
  does the second on Windows Server 2025 x86-64 and on Windows 11 arm64.
- Nothing loads the i686 ones on its own: 32-bit Windows 10 is not among the runners. They run in a 32-bit prefix of Wine,
  except that Wine has no ExAllocatePool2 and no memory of the calling process.

## Not there

- `/GS` for xlang code (`--gs=on` is refused).
- KMDF: such a driver starts in the library WdfDriverEntry.lib of the WDK, which wants to be the entry itself.
- A package for minifilters. The declarations of fltmgr.sys are all it needs.
