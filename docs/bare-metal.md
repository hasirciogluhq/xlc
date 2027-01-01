# Bare metal

How to write a program with no OS under it: a kernel, a boot stub, firmware. The complete example
for each CPU is a program that QEMU boots: test/e2e/bare/x86_64.xl, aarch64.xl and cortex_m.xl.

## Targets

- The OS word `none` names a target without an OS: `x86_64-unknown-none`, `aarch64-unknown-none`,
  and for a Cortex-M microcontroller (STM32 and others) one of these:
  - `thumbv7m-none-eabi`: Cortex-M3.
  - `thumbv7em-none-eabi`: Cortex-M4 or M7, without the FPU.
  - `thumbv7em-none-eabihf`: Cortex-M4F or M7, with the FPU.
- The sources see `os == "none"`.
- The output is a static ELF image. There is no system call (`syscall` is E0714), no C library and
  no shared library.
- **Supported now:** x86_64, aarch64, thumbv7m and thumbv7em. i686 and the 32-bit Cortex-A are E0714.
  A Cortex-M0, M23 or M33 (`thumbv6m`, `thumbv8m`) is an unknown target.

```
xlc kernel.xl --target x86_64-unknown-none -o kernel
```

## The entry

- The `@entry` function is the entry point of the image (`_start`). Nothing runs before it: no
  stack is set up, no hook has run, `.bss` holds what the loader left there.
- It takes no parameters (E0755). It is usually `@naked` and sets the stack pointer first.
- Nothing runs the `@init` hooks. `declare fn _xl_initAll()` declares the function that does; call
  it once memory works. `_xl_finiAll` runs the `@fini` hooks. Only a target without an OS may
  declare `_xl_initAll` (E0726 elsewhere).
- The entry may be used as a value, for a boot header or a vector table (E0727 elsewhere).

## The forms

A form with no meaning is E0800.

- `@naked fn name() { __builtin_asm("...") }`: the code is the templates alone, with no prolog and
  no epilog. The body holds `__builtin_asm` only, with `in(sym)` operands only. There is no return
  type. The template returns by itself; code that runs past the end traps.
- `@align(N) fn name() { }`: the code starts at a multiple of N, a power of two from 4 to 65536.
- `@align(N) global g: T`: the address of the global is a multiple of N, a power of two from 1 to
  4096. It is never less than the type needs.
- `@section("name") global g: T = v`: the section of a global in the object. A `const` goes in a
  read-only section, any other global in a writable one. A name that starts with `.bss` is a section
  of zero bytes the file does not hold. ELF and COFF; an error in a Mach-O object.
- `@section("name") fn f() { }`: the section of a function's code, with a body and not `.bss`. Its
  unwind data and its debug information stay where those of every function are. The optimizer moves no
  code between two sections: a function is inlined into one of another section only when it has no
  section itself and is `@inline`. What the name means is the linker's matter: `INIT` and `PAGE` of a
  Windows driver are in docs/windows-driver.md.
- `in(sym) name`: an `__builtin_asm` operand that is the address of a function or a global. It
  stands where an address stands. x86: `call {0}`, `lea rax, [rip + {0}]`, `mov eax, {0}`. arm64:
  `b {0}`, `bl {0}`, `adrp x0, {0}`, `add x0, x0, :lo12:{0}`. arm: `b {0}`, `bl {0}`, `ldr r0, ={0}`.
- A global whose address or layout the hardware reads needs `@repr(c)` or `@packed` on its type,
  since the default layout orders the fields, and `@align(N)` on the type or the global for its
  alignment.

These forms also work on an OS target of the same CPU.

## The x86 assembler

- The system instructions are listed at the top of src/codegen/x86/asm/system.xl: descriptor
  tables, control, debug and segment registers, model specific registers, ports, interrupt
  returns, string moves.
- The other instructions are listed at the top of three files beside it: integer.xl (shifts, long products, carry
  chains, bits), sse.xl (SSE, SHA, AES, `pclmulqdq`) and avx.xl (AVX2, scalar FMA). `clobber("xmm6")` names a
  vector register the template writes; a vector register cannot be an operand.
- `.code32` and `.code64` switch the mode for the rest of one template. Each `__builtin_asm` starts
  in the mode of the target, so a 32-bit boot stub writes `.code32` in each one.
- `rdseed` and `rdrand` take a 16, 32 or 64-bit register and set CF when it holds a number.
- `rdsspd`, `rdsspq`, `incsspd` and `incsspq` read and pop the shadow stack. Without one `rdssp` leaves its register as
  it was, and `incssp` is not allowed.
- `.byte 0x0f, 0xc7, 0xf8` puts bytes as they are: an instruction the assembler does not know.

## The arm64 assembler

- The system instructions are listed at the top of src/codegen/arm64/isel/system.xl: `mrs` and
  `msr` of the named registers or of any register as `S3_0_C1_C0_0`, `eret`, `hvc`, `smc`, the
  barriers, the cache, TLB and address operations, and pairs of q registers.
- The arithmetic, vector, float and cryptography instructions are listed at the top of wide.xl, vector.xl, fpu.xl,
  crypto.xl and access.xl beside it.
- `.balign N` in a `@naked` function pads with `nop`. An exception vector table is one `@naked
  @align(2048)` function with a `.balign 128` between its entries.

- `mrs x0, rndr` and `mrs x0, rndrrs` read a random number on a CPU with FEAT_RNG (ID_AA64ISAR0_EL1);
  the Z flag is 1 when there is none yet.

## The arm64 CPU

- An atomic builtin is a loop of `ldaxr`/`stlxr`, which every arm64 CPU has. With a `--cpu` that has
  the instructions of ARMv8.1 (LSE), such as Cortex-A55 or Cortex-A76, it is one of those.
- A copy of a value may access memory at an address that is not a multiple of the access size. The
  CPU refuses that while the MMU is off, since all memory is then device memory. Turn the MMU on
  before copying arrays or structs of bytes.
- Floats trap until CPACR_EL1.FPEN allows them.

## Cortex-M

- The CPU reads the initial stack pointer and the address of the reset handler from the start of the
  flash. That table is a `const` with `@section(".vectors")`: an `@repr(c)` struct of a `usize` and
  an array of `fn()`. The `@entry` function is the reset handler, so `reset` is its second word.
- The reset handler copies `.data` from `__data_load` and clears `.bss`, then calls the program.
- An exception or interrupt handler is an ordinary `fn()`. The CPU saves the registers a call may
  change, and the return of the function ends the exception. Only a task switch needs `@naked`.
- The image goes in the flash and the data in the RAM. For an STM32:
  `--link-arg -Wl,--image-base=0x08000000 --link-arg -Wl,-Tdata=0x20000000`.
  `objcopy -O binary` makes the file a flash tool writes.
- The system instructions are listed at the top of src/codegen/arm32/isel/system.xl: `mrs` and `msr`
  of the special registers, `cpsie`, `cpsid`, and the multiple loads and stores.
- Floats need `thumbv7em-none-eabihf` and are `f32` only. An `f64` operation, any float on the other
  two targets, and a conversion between a float and a 64-bit integer are E0714. The FPU is off until
  the program sets CPACR. The builtin definition `fpu` is false on the two targets without one, so
  `#if fpu` guards code that saves float registers.
- A 64-bit atomic is E0714: the CPU has no exclusive access of 8 bytes.

## Device memory

Read and write a device register with `__builtin_atomicLoad` and `__builtin_atomicStore` and
`MemoryOrder.relaxed`. Each one is one access of the width of the type; the optimizer does not
remove, repeat or merge it. A plain load or store has no such promise.

## Thread-locals

A `@threadLocal` global (docs/thread-local.md) is one variable for each CPU, or for each thread of a
kernel. On x86_64 and aarch64 the program sets it up itself before the first use:

- The first CPU's block is reserved. Copy `__tls_image` .. `__tls_image_end` to `__tls_data`, on x86_64 write
  the address of `__tls_pointer` at `__tls_pointer`, and load that address into the FS base (MSR
  0xc0000100) or TPIDR_EL0.
- Another CPU needs a block of its own with the same layout: `__tls_data` .. `__tls_data_end` at the same
  distance from its thread pointer, zero before the copy.

Declare the names as `declare global __tls_pointer: u8` and use their addresses. test/e2e/bare shows both.
The arm targets have no thread-locals (E0801).

## SIMD registers

The compiler uses a SIMD or float register only for float values of the program. It does not
vectorize for a target without an OS, and copies memory through general registers. An interrupt
handler that uses no float therefore saves the general registers only.

## The image

- The first segment starts at the image base: the read-only sections named by `@section`, in the
  order of the inputs, then the code and the read-only data. The ELF headers are not loaded.
- The writable segment follows on a new page. A global without a value is in `.bss`.
- A section named `.note...` also gets a PT_NOTE header.
- `--link-arg -Wl,--image-base=ADDR` sets the image base. The default is 0x400000 on x86_64 and
  aarch64, 0x10000 on arm.
- `--link-arg -Wl,-Tdata=ADDR` sets where the writable segment runs. It is then loaded behind the
  first segment (`p_paddr`), and the start code copies it.
- The linker defines `_etext`, `__data_start`, `__data_load`, `_edata`, `__bss_start` and `_end`.
  `__data_load` is where the bytes of `__data_start` are loaded.

## Booting x86-64 in QEMU

`qemu-system-x86_64 -kernel` starts an ELF image that holds a PVH note: the 32-bit physical entry
address, in 32-bit protected mode with paging off
(https://xenbits.xen.org/docs/unstable/misc/pvh.html). The example holds the note, the switch to
long mode, an interrupt table and a timer.

## Booting arm64 in QEMU

`qemu-system-aarch64 -M virt -cpu cortex-a76 -kernel` loads an ELF image and enters it at EL1 with
the MMU off. RAM starts at 0x40000000, and QEMU puts the device tree there, so the example is linked
at 0x40080000. It turns the MMU on, takes interrupts through the GICv2 and ends with a PSCI call.

## Running Cortex-M in QEMU

`qemu-system-arm -M netduinoplus2 -semihosting -kernel` runs the image of an STM32F405, and
`-M mps2-an385` one for a Cortex-M3 with its flash at 0. The example is one source for both boards. It
prints on the UART, takes an `svc`, switches two tasks with SysTick and PendSV, and ends with a
semihosting call. It has not run on a physical board.

## Tests

- test/unit/x86_asm_system.test.xl, arm64_asm_system.test.xl, arm32_asm_system.test.xl: the encoding
  of the system instructions.
- test/e2e/bare/cortex_m_refused.xl: what a Cortex-M cannot run.
- test/unit/diag/machine_attrs.xl, bare_entry.xl: the refused forms.
- test/e2e/bare: the kernels, run by tools/harness/src/testing/e2e/cases/bare.ts at -O0 and -O3.
  Without QEMU they are built and not run.
