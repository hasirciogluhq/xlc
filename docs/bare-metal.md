# Bare metal

How to write a program with no OS under it: a kernel, a boot stub, firmware. The complete example
is test/e2e/bare/x86_64.xl, a kernel that QEMU boots.

## Targets

- The OS word `none` names a target without an OS: `x86_64-unknown-none`. The sources see
  `os == "none"`.
- The output is a static ELF image. There is no system call (`syscall` is E0714), no C library and
  no shared library.
- **Supported now:** x86_64. Any other CPU is E0714.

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
  stands where an address stands: `call {0}`, `lea rax, [rip + {0}]`, `mov eax, {0}`.
- A global whose address or layout the hardware reads needs `@repr(c)` or `@packed` on its type,
  since the default layout orders the fields, and `@align(N)` on the type for its alignment.

These forms also work on an OS target of the same CPU.

## The x86 assembler

- The system instructions are listed at the top of src/codegen/x86/asm/system.xl: descriptor
  tables, control, debug and segment registers, model specific registers, ports, interrupt
  returns, string moves.
- `.code32` and `.code64` switch the mode for the rest of one template. Each `__builtin_asm` starts
  in the mode of the target, so a 32-bit boot stub writes `.code32` in each one.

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
- `--link-arg -Wl,--image-base=ADDR` sets the image base. The default is 0x400000 on x86_64.
- `--link-arg -Wl,-Tdata=ADDR` sets where the writable segment runs. It is then loaded behind the
  first segment (`p_paddr`), and the start code copies it.
- The linker defines `_etext`, `__data_start`, `__data_load`, `_edata`, `__bss_start` and `_end`.
  `__data_load` is where the bytes of `__data_start` are loaded.

## Booting x86-64 in QEMU

`qemu-system-x86_64 -kernel` starts an ELF image that holds a PVH note: the 32-bit physical entry
address, in 32-bit protected mode with paging off
(https://xenbits.xen.org/docs/unstable/misc/pvh.html). The example holds the note, the switch to
long mode, an interrupt table and a timer.

## Tests

- test/unit/x86_asm_system.test.xl: the bytes of the system instructions.
- test/unit/diag/machine_attrs.xl, bare_entry.xl: the refused forms.
- test/e2e/bare: the kernels, run by tools/harness/src/testing/e2e/cases/bare.ts at -O0 and -O3.
  Without QEMU they are built and not run.
