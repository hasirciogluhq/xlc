# Bare metal

How to write a program with no OS under it: a kernel, a boot stub, firmware. The complete example
for each CPU is a kernel that QEMU boots: test/e2e/bare/x86_64.xl and aarch64.xl.

## Targets

- The OS word `none` names a target without an OS: `x86_64-unknown-none`, `aarch64-unknown-none`.
  The sources see `os == "none"`.
- The output is a static ELF image. There is no system call (`syscall` is E0714), no C library and
  no shared library.
- **Supported now:** x86_64 and aarch64. Any other CPU is E0714.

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
- `@section("name") global g: T = v`: the output section of a global. A `const` goes in a read-only
  section, any other global in a writable one. A name that starts with `.bss` is a section of zero
  bytes the file does not hold. ELF only.
- `in(sym) name`: an `__builtin_asm` operand that is the address of a function or a global. It
  stands where an address stands. x86: `call {0}`, `lea rax, [rip + {0}]`, `mov eax, {0}`. arm64:
  `b {0}`, `bl {0}`, `adrp x0, {0}`, `add x0, x0, :lo12:{0}`.
- A global whose address or layout the hardware reads needs `@repr(c)` or `@packed` on its type,
  since the default layout orders the fields, and `@align(N)` on the type for its alignment.

These forms also work on an OS target of the same CPU.

## The x86 assembler

- The system instructions are listed at the top of src/codegen/x86/asm/system.xl: descriptor
  tables, control, debug and segment registers, model specific registers, ports, interrupt
  returns, string moves.
- `.code32` and `.code64` switch the mode for the rest of one template. Each `__builtin_asm` starts
  in the mode of the target, so a 32-bit boot stub writes `.code32` in each one.

## The arm64 assembler

- The system instructions are listed at the top of src/codegen/arm64/isel/system.xl: `mrs` and
  `msr` of the named registers or of any register as `S3_0_C1_C0_0`, `eret`, `hvc`, `smc`, the
  barriers, the cache, TLB and address operations, and pairs of q registers.
- `.balign N` in a `@naked` function pads with `nop`. An exception vector table is one `@naked
  @align(2048)` function with a `.balign 128` between its entries.

## The arm64 CPU

- The atomic builtins use the instructions of ARMv8.1 (LSE). A Cortex-A53 or Cortex-A72 does not
  have them; a Cortex-A55, Cortex-A76 or later does.
- A copy of a value may access memory at an address that is not a multiple of the access size. The
  CPU refuses that while the MMU is off, since all memory is then device memory. Turn the MMU on
  before copying arrays or structs of bytes.
- Floats trap until CPACR_EL1.FPEN allows them.

## Device memory

Read and write a device register with `__builtin_atomicLoad` and `__builtin_atomicStore` and
`MemoryOrder.relaxed`. Each one is one access of the width of the type; the optimizer does not
remove, repeat or merge it. A plain load or store has no such promise.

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
  aarch64.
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

## Tests

- test/unit/x86_asm_system.test.xl, arm64_asm_system.test.xl: the encoding of the system
  instructions.
- test/unit/diag/machine_attrs.xl, bare_entry.xl: the refused forms.
- test/e2e/bare: the kernels, run by tools/harness/src/testing/e2e/cases/bare.ts at -O0 and -O3.
  Without QEMU they are built and not run.
