# Thread-local globals and weak names

```
@threadLocal global depth: i32 = 1
@threadLocal global buffer: [u8; 256]

fn enter() { depth += 1 }              // the variable of the thread that runs this
```

## Rules

- `@threadLocal global x: T = c`: every thread has its own `x`, which starts as `c`, or as zero
  without a value. The value is a constant, as for any global. A store in one thread is not seen by
  another.
- It is read, written, borrowed and exported like any global (`@threadLocal export(c) global`).
- `&x` is the address in the running thread. It is valid until that thread ends. It MUST NOT be kept
  across a switch of a fiber to another thread: read `x` again there.
- `@align(N)` works as on any global. On Windows the image asks the loader for it, and it is the loader
  that places the block: Wine does not keep an alignment above 16. On macOS an alignment above 16 is
  not kept: dyld takes the block from `malloc`, whatever the image asks for
  (https://github.com/apple-oss-distributions/dyld/blob/main/libdyld/ThreadLocalVariables.cpp).
- `&x` is no constant: in the initializer of a global it is E0707.
- Nothing runs when a thread ends. A thread-local is not dropped, as no global is.
- E0801: `@threadLocal` with arguments, on something else than a `global`, on a `const` or a
  `declare`, together with `@section`, or for a target without thread-locals: every 32-bit target,
  and `--emit=driver`.

## Targets

| Target | How the address is found |
| --- | --- |
| Linux, bare metal: a program, `--emit=obj`, `--emit=static` | the thread pointer (`fs:[0]`, `TPIDR_EL0`) plus a constant |
| Linux: `--emit=shared`, `--emit=unit` | a getter with a key (below) |
| Windows | the image's entry (`_tls_index`) in the array at TEB + 0x58, plus a constant |
| macOS | the descriptor in `__thread_vars`, whose first word is the getter dyld sets |

The model is `XlcHirModule.tlsModel`. MIR has three constants for it (src/mir/model.xl): the address,
the key and the getter; a call of the getter is an ordinary call. The code is in `isel/thread.xl` of
x86_64 and arm64.

### ELF

- `.tdata` holds the values and `.tbss` the zeros. PT_TLS names both. x86-64 puts the block below the
  thread pointer, arm64 puts it 16 bytes above (https://www.akkadia.org/drepper/tls.pdf).
- The key is a GOT pair: the number the loader gives the image (DTPMOD64) and the place in its block. The
  getter `xl$tlsGet`, weak and hidden, is in every object that uses it. For the number 0 it adds the
  second word to the thread pointer, which is how xlc's linker fills the pair in a program; else it calls
  `__tls_get_addr`. A library therefore works when it is loaded by `dlopen` after its threads started.
- A C object may use the general, local and initial models of the psABI. On arm64 it needs
  `-mtls-dialect=trad` when it is built with `-fPIC`: TLS descriptors are not supported.
- GNU ld cannot link the objects of a unit into a program: it expects the exact code sequence of a C
  compiler for the pair. xlc's linker can.

### The first thread

Under a dynamic loader (`--crt=dynamic`) the loader makes the block. In a static program `_start` does.
The linker reserves the block and defines these names, for the start code and for a library that makes
threads itself. All are 0 in a program without thread-locals, and under a loader.

| Name | Address of |
| --- | --- |
| `__tls_image`, `__tls_image_end` | the first values, in the image |
| `__tls_data`, `__tls_data_end` | the first thread's variables |
| `__tls_pointer` | the first thread's thread pointer |

A new thread's block has the same layout: the variables at the same distance from its thread pointer,
which has the same place in a page (that keeps the alignment), the image copied, the rest zero. On
x86-64 the word at the thread pointer holds the thread pointer itself, and 64 bytes from there on belong
to the system; on arm64 the 16 bytes at the thread pointer do.

A program with a C library MUST make its threads with `pthread_create`: only the C library knows the
blocks of every loaded library.

Without an OS nobody runs this start code: see docs/bare-metal.md.

### PE and Mach-O

- PE: the values are in `.tls$`, and `_tls_used` is the directory. The loader fills `_tls_index` and
  makes a block for every thread, also in a DLL loaded later, but not for a DLL without imports: the
  linker gives such a DLL the import of `GetCurrentThreadId` from kernel32. xlc's objects need `_tls_index` from the C
  runtime when another linker links them.
- Mach-O: `__thread_vars` has a descriptor of three words for each variable: `_tlv_bootstrap`, which dyld
  replaces, a key, and the offset in the block. The values are in `__thread_data`.

## Weak names

```
@weak declare fn pthread_self() -> usize
@weak declare global __tls_pointer: u8

if pthread_self as usize != 0 { ... }
```

- `@weak declare` names a function or a global that another object or a loaded library may define. A program
  links without it. The address is then 0, and the program MUST test it before the use.
- In `--emit=shared` the name is a weak import, which the process that loads the library may define.
- A weak name does not pull a member out of a static library.
- Only ELF targets have weak names. E0802: another target, arguments, or something else than a `declare`.
