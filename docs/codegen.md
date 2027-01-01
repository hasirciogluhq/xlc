# Codegen notes

The memory file of the native code generator: the layout of src/codegen, the target facts it
relies on, each with its source. Keep it current with every codegen change.

## Layout

- **target/** The target description. Parses a triple into arch, vendor, os, env, the object
  format, the pointer width and the endianness; `hostTarget()`. session/config.xl and cli.xl
  read it. Knows nothing about code generation.
- **obj/** The format-neutral object: sections by kind (SEC_TEXT, SEC_CSTRING, SEC_CONST,
  SEC_DATA), symbols spelled as in the source with a binding (global, local, weak), and
  relocations by meaning (R_ABS64, R_BRANCH26, R_PAGE21, R_PAGEOFF12, R_GOT_PAGE21,
  R_GOT_PAGEOFF12). Selectors fill it, writers serialize it. obj/store.xl turns it into bytes
  and back (a unit's `obj:KEY`, docs/units.md); obj/reach.xl merges a set of objects into one
  that holds only what given root names reach (atoms cut at symbols, landing pads excepted; the
  unwind table and `.pdata` keep the entries of kept functions).
- **macho/** The Mach-O writer (macOS). Owns the `_` symbol prefix, section and segment names,
  ARM64_RELOC_* numbers and the nlist order.
- **elf/** The ELF writer, `writeElf(o, machine)`: ELF64 with RELA for EM_AARCH64, ELF32 with
  REL for EM_ARM (addends stay in the section bytes, `$a` or `$t` and `$d` mapping symbols per
  section).
  Owns the R_AARCH64_* and R_ARM_* numbers and the locals-first symbol order.
- **coff/** The COFF writer, `writeCoff(o)`: IMAGE_FILE_MACHINE_ARM64 objects for Windows. Owns
  the IMAGE_REL_ARM64_* numbers, section symbols, weak externals and the `__imp_` rewrite of
  GOT-style accesses (see "Windows arm64").
- **Input.** Every selector reads function bodies from the MIR (src/mir/model.xl), found by the
  function's name, and the declarations (types, globals and their constant initializers, vtables,
  itables, roles) from the flat HIR module. No selector walks a HIR body.
- **common/** What every selector shares: layout.xl (`Layouts(m, ptrBytes)`: sizes, alignments,
  field offsets at the target's pointer width), types.xl (`scalarOfW(m, ty, ptrBits)`),
  syms.xl (the `Syms` table and `flushSyms` into the object), mirinfo.xl (`analyzeBody`: use
  counts, the folded temporaries that get no slot and are evaluated where they are read,
  address-taken locals, the type of a place or operand), regalloc.xl (registers by weight and
  spans, arm64 and x86-64), loopregs.xl (a copy for a loop of a local without a register), select.xl (the branches that only pick a local's value, for
  `csel`/`cmov`), split.xl (the functions cut into parts for several threads), positions.xl
  (`Positions`: the source place of each byte range of a function's code, and the rules by which
  a selector sets it; inlined code has a scope that names the call, from `Body.inlined`, and a
  bounds check a pass moved keeps its place, from `Projection.origin`), repeat.xl (`[v; n]` on x86-64, i686 and arm32: a zero value is one block of
  zeroes, a longer repeat than 16 of another value a few stores and one forward copy), early.xl (the
  paths before the prolog, below).
- **Paths before the prolog** (common/early.xl, arm64 and x86-64, from `-O1`; `genEarly` of each
  func.xl). A test and a return at the start of a function, or a fast path beside a slow one that
  calls (`if len == cap { grow() } data[len] = x`), needs no frame. Such blocks are emitted first, with
  the parameters in the registers they arrive in, and every edge out of them goes to the prolog: only
  the rest pays for the frame and the saved registers.
  - The blocks hold only integer-class values, loads and stores; no check, division, float, slot, call
    or loop. A block that stores has only returns behind it, so the rest may start again: at the one
    block the paths leave to, after the definitions on the way are made again, or at block 0.
  - At most 7 blocks in a row and 20 statements and terminators in a function that calls, else 3 blocks
    in a row. A C function, one with a `try` and one that returns a float or an aggregate have none.
  - x86-64 needs rcx and rdx as scratch, where parameters arrive too. `frameless` reads the code back
    and takes it away again when it writes a parameter or names the stack.
  - The Windows unwind records of arm64 and x86-64 begin at the prolog. Code of no record is a leaf
    function to the system, whose return address is in x30 or at rsp: true there.
  - A variable has no place in this code. test/unit/early_return.test.xl.
- **Vectors** (common/vector.xl holds the types and the statements; vec.xl of each 64-bit selector, avx.xl
  for 32 bytes). Only `-O3` passes make them: src/mir/opt/vectorize.xl for loops, search.xl for loops
  that look for an element, extreme.xl for the least or the greatest one,
  condstore.xl for loops that write under a condition, condsum.xl for those that add under one, slp.xl for neighbours in memory. No vector lives across a call, so no callee has to save one.
  - arm64 uses NEON, x86-64 SSE2. A `--cpu` with AVX2 (`hasAvx2`: x86-64-v3, haswell, znver1 and later)
    gives loops vectors of 32 bytes; the output then runs only on such a CPU. slp.xl stays at 16 bytes.
  - Every instruction on a ymm register is VEX-coded, and `vzeroupper` stands where a block follows that has no
    such vectors and that none lives through (`clearAfter`, `clearBefore`). The peephole pass does not look into VEX forms.
  - A search may end before its bound, and the memory behind the hit may not exist. It reads aligned blocks of
    two vectors, each in one page, and the first element of each is surely read. test/unit/search_page.test.xl.
  - A loop that keeps the least or the greatest element, or its index (src/mir/opt/extreme.xl), passes over blocks of
    four vectors without a better element. A block with one goes through a copy of the old turns, which decides, so equal
    elements and NaN keep their rule. After a hit in the first block the copy runs over twice as many blocks, so a falling
    sequence is not slower. The hit must change what the loop compares with: a count of elements below a bound stays
    scalar. SSE2 orders no 64-bit integers; AVX2 does. Proofs stand in extreme.xl and vectorize.xl.
  - A loop that writes an element only under a condition, and reads it each turn (src/mir/opt/condstore.xl), going up or
    down, compares aligned blocks. It writes a block only when a condition holds in it, so a page the program does not
    write stays unwritten; the other elements get back what was read. A NaN must decide as the lanes do, so floats
    with `<=` or `>=` stay scalar. Proofs stand in condstore.xl; test/unit/condstore_page.test.xl.
  - A loop that adds only under a condition (src/mir/opt/condsum.xl) counts the lanes with a hit. A value no turn
    changes is multiplied by that count behind the loop; for an index the loop also adds up the places of the hits, 16 bytes at a
    time, since the numbers of 32 byte lanes do not fit a byte. Elements without a hit are added as 0.
  - `fold` gives an integer of the width of a lane with the sign of its result type: the lanes of an order keep the
    type of their elements, unsigned or float.
  - A sum of floats keeps its order and is not vectorized.
- **Runs** (src/mir/opt/runs.xl, `-O3`): `Vec.push` in a loop tests in every turn whether the buffer is full. The turns up to
  that limit make a loop of one block without the test, which the vector passes, widen.xl and `unroll` take. It is
  entered from outside and from the path that grows the buffer; below 8 turns the old loop runs.
- **Unrolled loops** (src/mir/opt/vectorize.xl `unroll`, `-O3`): a loop of one block with up to 12 statements and no
  check runs 4 turns per jump, the rest in the loop as it was. The turns keep the order of the statements, so a local
  may be written twice (widen.xl `reassigns`); it has no step then. Every turn has its own temporaries, which the
  selector still folds. test/unit/unroll_reassign.test.xl.
- **Fields in locals** (src/mir/opt/promote.xl, `-O3`, not with `-g2`): a loop that writes scalar fields of a local
  whose address is not taken in it, or on any way to it, holds them in locals. They are stored back on every exit,
  and before a call, a drop or a checked statement. A loop with an unwind edge or a `catch` stays.
  An address that a call only borrows (`lends.xl`) is no reason to stop: no other pointer leads to the local, so the
  fields are stored before the call and loaded behind it. This pays when some turns go around the call, as around the
  growth of a list.
- **Lent addresses** (src/mir/opt/lends.xl, from `-O2`): `findLends` finds, for every parameter of every function,
  whether the function keeps the pointer. A local whose address goes only to such parameters is changed by no store
  through another pointer and by no call that does not get it (memory.xl, gvn.xl, promote.xl).
- **Pointers that go** (src/mir/opt/unborrow.xl): a pointer to a local is followed through casts that keep the bytes.
  Where it has to stay, a place behind it still names the local (`nameTargets`), so one value has one name.
- **Views and small aggregates** (src/mir/opt/sroa.xl): a `str` or a slice whose indexes need no check is a pointer and a
  length (the run `views`, behind bce). An aggregate of up to four scalars without bytes between them is stored field by
  field: built on the stack and copied in wide pieces, it is read before its narrow stores have landed (vec/struct-vec
  took twice the time).
- **Elements** (src/mir/opt/elements.xl, `-O3`): `(p as usize + (i << k)) as *T`, as the stdlib spells an element, becomes
  `p[i]`, which has one address form on every CPU.
- **Shared pointers** (src/mir/opt/strides.xl, `-O3`): elements at fixed distances from a counter share one pointer that
  moves with the loop (`strides` for sums, `offsets` for places). A lone `p[i + 5]` gets a pointer `&p[5]` before the
  loop, two a loop at most, where the instructions have one width.
- **Loops without jumps on data** (`-O3`). arms.xl: a branch that stores one of the two values it compared and then
  counts, as the merge of two runs does, is a choice. grid.xl: a table row whose element changes under two conditions on
  loaded values keeps the element before it in a local and stores through a chosen pointer, to a spare local when the
  program stores nothing; dp/lcs takes less than half the time. test/unit/opt_loop_memory.test.xl.
- **Tests decided on the way** (src/mir/opt/decide.xl): a way into a block that knows the outcome of its test goes past
  it, also when other ways do not know it. At `-O3` a test behind another one of the same two values is settled.
- **Down loops** (src/mir/opt/upward.xl, called by vectorize): a loop of one block that counts down to zero and only
  folds into integers with `+ ^ | & *` counts up, so it gets vectors. test/unit/opt_promote.test.xl.
- **Copies that go down** (src/mir/opt/widen.xl): elements are copied one by one until the store address is a
  multiple of 32. Unaligned stores made an overlapping move about a quarter slower on Apple arm64.
- **Detours** (src/mir/opt/layout.xl, `-O3`): a short path of a loop that calls, such as the growth of a vector, is
  placed behind the loop, so the usual turn takes no jump over it.
- **Remainders** (src/mir/opt/reduce.xl, `-O3`, 64-bit targets): an unsigned `x % c` with `x` below `2 * c` is
  `x - c` picked by a select, not a multiply and a shift (divide.xl). The bound of `x` comes from all writes of the
  locals it is made of; a parameter, a call result or a local a pointer reaches has the bound of its type.
  test/unit/remainder.test.xl.
- **Threads.** With 64 functions or more to define and more than one thread (util/parallel.xl),
  each selector's `select` cuts the functions, in index order, into contiguous parts of about
  equal MIR weight, at least 16 functions each. Each part runs on a worker with a generator of
  its own (its own object, code buffer, labels, symbols, layouts); the generator records the
  labels it binds and the text of each literal, and keeps its errors to print in order. Then
  `absorb` appends the parts in order: code, labels and branches shifted, symbols interned in
  the order of first use (literals and arm64 float constants made again in the main
  generator), relocations, landing pads, Windows unwind records, runtime routines. The object
  is the same bytes for every thread count (checked on every target).
- **Body shape, all selectors.** func.xl lays out the blocks reached from block 0 in block order
  (a jump to the block laid out next is left out; a branch tests the inverse condition when its
  true target comes next; when neither target does, the 64-bit selectors test for the jump back to the
  start of a loop, so a turn takes one jump), then the landing pad's blocks after the epilog. stmt.xl generates
  `place = rvalue` (scalar: value, then place; aggregate: the place's address first, then the
  value, built in place when no operand reads the destination). Calls are only terminators, so no
  call happens inside an expression; call.xl writes a memory result straight to the destination.
- **Tail calls, arm64 and x86-64, from `-O2`** (common/tail.xl `findTails`, `tailFits` and `genTail` of
  each call.xl). A call whose result the function only returns takes the frame down first and is a jump.
  - Not in a function with a `try`, a landing pad, an address-taken local or an `asm` template, not for a
    call that never returns, and not with the Win64 C convention on either side.
  - Stack arguments must fit where the function's own came. An aggregate argument must be a parameter
    handed on whole, once.
  - Such a call clobbers nothing for regalloc.xl. Each has its own epilog, which the call frame data
    describes (`Positions.exits`). The function is missing from a backtrace taken in the callee.
  - test/unit/tail_calls.test.xl.
- **arm64/encode/** The A64 instruction encoders (index.xl integer and memory, float.xl, atomic.xl).
- **arm64 baseline**: ARMv8.0, so code runs on a Cortex-A53 or A72. An atomic is a loop of
  `ldaxr`/`stlxr`. Apple targets, and a `--cpu` that has them (`hasLse` in target/index.xl), use the
  ARMv8.1 instructions (`casal`, `ldaddal`, `swpal`).
- **arm64/isel/** The A64 instruction selector over MIR (frames, operands, rvalues, statements,
  terminators, calls, conventions, data, boot). The OS shows in `syscall` (call.xl), the boot
  code (data.xl), the C convention's stack arguments (conv.xl) and the Windows unwind data
  (winunwind.xl), all switched on `g.target.os`.
- **arm32/encode/** The A32 (ARM state) encoders: index.xl integer, memory, branches, ldrex/strex;
  vfp.xl the VFPv3 arithmetic, compare, conversions and core<->VFP moves; thumb.xl rewrites one
  A32 word into one 32-bit T32 word (see "T32" under "arm32 selector").
- **arm32/isel/** The arm32 selector (armv7-a, VFPv3-D16, AAPCS32 hard-float, Linux; ARMv7-M
  without an OS, docs/bare-metal.md): gen.xl state and value model, conv.xl the convention,
  expr.xl, call.xl, stmt.xl, func.xl, data.xl (data, boot, runtime routines), asm.xl
  `__builtin_asm`, system.xl its instructions for firmware, index.xl `select`.
- **native/** The driver: target -> selector -> writer -> file. Rejects targets without a backend
  with E0714.
- **header.xl** The C header writer (`--emit=header`).
- **x86/encode/** The shared x86 encoder for both modes (index.xl): registers, ModRM/SIB,
  REX, the moves, ALU, shifts, branches, SSE and x87 forms. Verified against llvm-mc by
  test/native/x86_encode.xl and x86_asm.xl.
- **x86/asm/** The Intel-syntax assembler of `__builtin_asm` for both x86 selectors,
  `assemble(code, text, x64, err)` on top of x86/encode; labels `N:`, `Nf`/`Nb`, rel32 fixups.
- **x86_64/isel/** The x86-64 selector (index.xl select, gen, expr, conv, call, stmt, func, data,
  asm). Linux, macOS, the generic OS and Windows (see "x86-64 and i686").
- **i686/isel/** The i686 selector (32-bit, Linux and Windows): gen, conv, expr, call, stmt, func,
  data, asm.
- **wasm/** The WebAssembly backend, from MIR to a whole module: docs/wasm.md.
- **Mach-O x86_64, ELF64/ELF32 x86, COFF AMD64/I386:** the writers below.
- The link step is src/driver (one file per format, see "Linking").

## Targets

- Triple form `arch-vendor-os[-env]`; the vendor may be left out (`aarch64-linux-gnu`), so the
  OS is found by name. https://clang.llvm.org/docs/CrossCompilation.html#target-triple,
  https://llvm.org/doxygen/classllvm_1_1Triple.html
- Arm triples in use:
  - macOS: `arm64-apple-macosx<ver>` (clang's spelling), `aarch64-apple-darwin` (Rust and GNU
    spelling). arm64 only; macOS never had a 32-bit Arm user space.
  - iOS: `arm64-apple-ios`. Not supported (no runtime, code signing required).
  - Linux 64-bit: `aarch64-unknown-linux-gnu`, `aarch64-unknown-linux-musl`, `aarch64-linux-gnu`.
  - Linux 32-bit: `armv7-unknown-linux-gnueabihf`, `arm-linux-gnueabihf` (hard float, VFP),
    `armv7-unknown-linux-musleabihf`, `arm-unknown-linux-gnueabi` (soft float).
  - Android: `aarch64-linux-android`, `armv7-linux-androideabi`. Not supported.
  - Windows on Arm: `aarch64-pc-windows-msvc`, short `aarch64-windows` (the OS is found by
    name). COFF, see "Windows arm64".
  - FreeBSD: `aarch64-unknown-freebsd`. Not supported.
  - Bare metal: `x86_64-unknown-none`, `aarch64-unknown-none`, `thumbv7m-none-eabi`,
    `thumbv7em-none-eabi`, `thumbv7em-none-eabihf`. `armv7a-none-eabi` is E0714 (docs/bare-metal.md).
  - Rust target list for reference: https://doc.rust-lang.org/nightly/rustc/platform-support.html
- **Supported now:** aarch64 on macos (Mach-O), linux (ELF) and windows (COFF), arm (32-bit) on linux (ELF32),
  x86-64 on macos, linux, windows (`x86_64-apple-darwin`, `x86_64-unknown-linux-gnu`,
  `x86_64-pc-windows-msvc`, `x86_64-unknown`), x86 (i686, 32-bit) on linux and windows
  (`i686-unknown-linux-gnu`, `i686-pc-windows-msvc`, `i686-unknown`), and the generic OS for
  aarch64, arm and x86-64 (`aarch64-unknown`, `armv7-unknown`, `x86_64-unknown`). WebAssembly:
  `wasm32-wasip1` and `wasm32-unknown-unknown` (docs/wasm.md); the generic OS rule does not hold for it.
- x86 triples: arch words i386, i486, i586, i686, x86 (arch `x86`, pointer width 32); x86_64,
  amd64, x64 (arch `x86_64`). No macOS i386 (rejected by target/index.xl).
- **The generic OS rule.** A triple with no known OS word (`aarch64`, `aarch64-unknown`,
  `aarch64-unknown-unknown`) is the generic OS and behaves exactly as Linux: ELF, Linux syscalls,
  own `_start`, static link without a C library. The sources see `os == "linux"`;
  `Target.generic` records that it was not named. Rationale: the only OS xlc can target without a
  C library and with a stable syscall ABI is Linux, so "unknown" picks the one that works.
- `arm` (armv7*, thumbv7*, armhf) parses, pointer width 32, linux and bare metal. Code is for armv7-a
  with VFPv3-D16 and the hard-float ABI: T32 (Thumb-2) when the triple starts with `thumb`, A32
  (ARM state) otherwise.

## Calls through a function value

- A `fn(...)` value is called with the xlang convention and a `fn(c)(...)` value with the C
  convention, on every target (`Callee.index` is the number of the convention, util/convention.xl). A
  function follows C when it is `export(c)`, `declare` or an adapter (`usesC`, hir/abi.xl).
- `stdcall`, `fastcall` and `thiscall` stand where the `c` of `export(c)` and `fn(c)(...)` does, and after
  `declare`: `declare(stdcall) fn f(...)`. They differ from `c` on i686 only; elsewhere they are the C
  convention, but still types of their own, so that one source is checked alike for every CPU.
- An adapter (lower/convention.xl) gives the name of a function another convention: `f$toC`, `f$tostdcall` and
  `f$fromC` call `f`. It is made where a value of the other type is wanted, once per program, like
  a drop glue. A `@naked` function gets none: its address is used as it is.
  test/unit/c_function_type.test.xl, test/e2e/bare/cortex_m.xl.
- `--guard=cf` (Windows) checks the target of each call through a function value, a vtable or an
  interface. x86-64 calls or jumps through the word `__guard_dispatch_icall_fptr` with the target in rax; arm64 (x15)
  and i686 (ecx) call through `__guard_check_icall_fptr` first (docs/pc-windows-msvc/layouts.md, section 8). The
  calls of the hook table in the boot code are not checked.
- In a whole program (no units, one object) a pointer that is one function everywhere becomes a
  direct call (mir/opt/fnparams.xl). At `-O3` a call that gives a known function to a parameter
  calls a copy of the callee, down the chain of callees. A copy is a body and a HIR function named
  `f$fpN`; its symbol has that name, and `-g` and the backtrace table show `f` (`sourceName`,
  hir/abi.xl). Limits: a body of cost 400, 8 copies of a function, and in all 2000 plus a twentieth
  of the cost of the program.

## arm64 calling convention and registers

- AAPCS64: x0-x7 arguments and results, x8 indirect result, x9-x15 temporaries, x16/x17 IP0/IP1
  (linker veneers may clobber them), x18 platform register, x19-x28 callee-saved, x29 frame
  pointer, x30 link register, sp 16-byte aligned at every public interface; d8-d15 low 64 bits
  callee-saved. https://github.com/ARM-software/abi-aa/blob/main/aapcs64/aapcs64.rst
- Apple: x18 reserved, never touched; frame pointer always kept with a frame record; stack
  arguments packed at natural size for the C convention; red zone 128 bytes; `char` signed;
  variadic arguments always on the stack.
  https://developer.apple.com/documentation/xcode/writing-arm64-code-for-apple-platforms
- Linux: x18 is a temporary; no red zone. The selector never uses x18 and always keeps x29, so
  one register plan serves both OSes.
- Register allocation (common/regalloc.xl, arm64/isel/regs.xl): registers go to locals by weight. The
  blocks reached from the entry are numbered in layout order, two positions per statement or
  terminator (reads, then the write); a backward data-flow pass gives live-in and live-out sets. The spans of a
  local are the positions where it is live, read or written (a folded temporary's reads count at its use), and
  two locals share a register when no span of one meets one of the other. A local with a span across a call
  terminator takes x19-x28 or d8-d15 (saved by the prolog); any other may also take x12-x15 or d24-d31, which
  leave the expression pool for that function only, so a leaf function saves nothing. One that also meets no call, return or
  prolog may take x8 and the last of x0-x7 (`RegSet.passing`). The pool keeps as many of those as the largest
  expression of the function takes (`bodyNeed`, an upper bound, and `HELD` for what the generators hold beside it).
  The local that costs most in memory for the positions it holds (uses weighted by loop depth) goes first. It prefers the
  register of a local it is copied from or to; when none is free it takes the one whose holders in the way cost less than it
  does, and those try again. A local without a register gets a copy with one for each innermost loop that names it
  (common/loopregs.xl), then the rest stays in a slot. A statement whose value reads no local
  held in the destination's register is computed straight into it. A local the landing pad
  names (common/mirinfo.xl `padLocals`) stays in memory, and a function with a `try` keeps every
  local there: the unwinder does not restore the callee-saved registers. A register local declared without a value
  (`local n: i32`) is a zeroing store the selector lowers as a scalar: `n` gets 0, or 0.0 for a
  float (genRvalueI, genRvalueF in isel/expr.xl); the W0772 analysis reports its use before an
  assignment. test/e2e/reg_alloc.xl, reg_locals.xl, zero_reg_local.xl.
- Instruction selection (arm64/isel/expr.xl, func.xl, emit.xl): an operand that is a register
  local is read in its home (`srcI`, `srcF`), so no operation, store, argument or return copies
  it first; a call result goes straight from x0 or d0 to a register local. A float is built in the register of its
  local also when its first operation reads that register (`builtInPlace`), and copied with `mov.16b`: `fmov` between
  two `d` registers takes cycles on Apple CPUs. `fmov` with an immediate gives the floats it can name. A call argument is
  computed straight in x0-x7 or d0-d7, which hold no local at a call; the integer ones leave the temporary
  pool until the call. Only when an argument may need more temporaries than x9-x15 have left (`operandNeed`,
  an upper bound) do the ones up to it wait in frame slots (call.xl). A call is a terminator, so no
  temporary is live across one and the frame has no spill area. An element access at a
  register index whose element size is the access size is one `ldr`/`str` with
  `[base, index, lsl #log2(size)]`; a base that is a register local or an array at offset 0 is
  used in place. A folded `x * y` under `+` or `-` becomes `madd`/`msub` (no constant factor;
  operands evaluated left to right). `add`, `sub` and `cmp` take a 12-bit immediate or one
  shifted by 12; a compare with a small negative constant is `cmn`; `and`, `orr`, `eor` take
  bitmask immediates. Two shifts that rotate a `u32` or `u64` local, by a constant or by `k` and `w - k`, are one
  `ror` (on x86-64 one `rol` or `ror`, x86_64/isel/rotate.xl), `x & ~y` is `bic`,
  and an operand shifted left by 1 to 4 is part of the operation; any other shift stays an instruction
  of its own, as a fused one delays both operands (crc32 was 13% slower). `x == 0` and `x != 0` (and nil)
  branch with `cbz`/`cbnz`. A select (common/select.xl: a branch whose arms only give one or two
  integer-class locals a constant, a local or up to two plain operations on them; a cast between two
  64-bit integers, such as `k as u64` of a `usize`, counts as a copy) becomes the flags, `csel` (or `cset` for 1 and 0) and a jump to the join;
  its arm blocks are not laid out. The `b` of a `return` to an epilog that follows is left out.
  When a form does not apply, the general sequence is emitted. test/e2e/isel_forms.xl,
  test/native/encode.xl (the register-offset, `cmn`, shifted `cmp`, `ccmp` and `ccmn` encodings).
- Chains of conditions (arm64/isel/chain.xl, from `-O1`): a branch whose target only branches again,
  with one target shared, takes both conditions in one: `cmp; ccmp; b.cond`, up to four conditions,
  and a select after them too. Every condition but the first is a compare of integers or a bool whose
  operands are constants and locals: a load through a pointer may be what the first one guards.
- The peephole pass (arm64/isel/peephole.xl, from `-O1`) runs on the words of one function before its
  branches are resolved: copies and zeros move into the words that read them, address sums and the low
  bits of a global's address into the load or store, shifts into the operation, neighbour loads and
  stores become `ldp` and `stp`, a compare with 0 or an `and` of one bit and its branch become `tbz` or
  `tbnz`, an `and` and its compare with 0 become `tst`, and the compare with 0 of a `cset` goes, as its flags are still there. Two loads stay apart when the function stores one of the two alone: a pair that waits for
  such a store was 13% slower in the loop of a map iterator.
  - A rotation and a shift to the right move into the logical operation or sum behind them, but not on a value the
    next turn of the loop computes with (`feedsNextTurn`): the joined word takes both operands a cycle earlier, which made
    SipHash of a long text 29% slower. The hash of a key in a lookup loop ends in its turn; 17 words less there let more
    lookups run at once. `x ^ x >> k` loses nothing and is always joined.
  - Words only go or change in place, so branches only get shorter: `tbz`, which reaches 32 KiB, is
    chosen by the distance before the pass, and past it the compare and the branch stay.
  - A form `decode` does not know reads every register. The register of a local is never dropped or
    renamed: the debug information names it. The words of `__builtin_asm`, jump tables and the parts the
    Windows unwind codes describe are not touched.
  - test/e2e/machine_code.xl reads the code of its own functions; test/unit/condition_chains.test.xl.
- Small loops in one page (arm64/isel/pages.xl, macOS from `-O2`): an Apple CPU runs a loop of a few instructions
  that lies across a 4 KiB page up to twice as long. The text section of a whole program is aligned to such a page, and a
  function with a loop of up to 64 instructions across one starts up to 63 `nop`s later. The object of one
  module (`--incremental`, units) is left as it is.
- Small loops in one line (arm64/isel/lines.xl, where pages.xl runs): the loop of comb sort ran up to a tenth slower
  when it started too late in a 64-byte line. An innermost loop of at most 16 instructions without a call, with a test
  that skips a part of it, gets `nop`s before it when it would cross a line, behind a jump when one is before it, and
  its function starts only where in a line its loops stay whole. A loop without such a test ran the same everywhere and
  is left alone. The text of the compiler grew by 0.2%; test/unit/small_loops.test.xl.
- A load just made (mir/opt/reload.xl, from `-O2`): gvn forwards a load only when the locals of its place are written
  once, and the index of a loop that walks is not. A later load of the same place takes the value, over a chain of
  blocks with one way in each, with no store into memory and no call between, and with no check the first load did not
  make. A store is known like a load. A load at the start of a loop that every way into the loop has at hand is carried
  in a local, as the parent of a union-find is from one turn to the next. Comb sort is unchanged; shell and heap sort gained 4%; test/unit/reload.test.xl.
  A product, a quotient or a sum of floats is not computed again either, as `x * x` of a loop's test and body.
- Copies (mir/opt/forward.xl, `-O3`): behind all of these, a read of a copy reads what was copied, across blocks too.
- A name for each value (mir/opt/rename.xl, from `-O2`): a local written several times in one block gets a new local for
  each value but the last, so the passes that follow locals written once see through code that updates in place. The
  rounds of an inlined SipHash lost their copies.
- The places of the slots (common/slots.xl) are functions over numbers with proofs: for three locals of any size and
  alignment no two slots share a byte, each is aligned, and with a stack cookie the arrays lie between the other locals
  and the cookie.
- A slot is aligned from the frame or stack pointer, so to 16 bytes at most (i686, arm32: 8). A local or an aggregate
  parameter of a type with a larger `@align(N)` whose address is taken moves into a room of its size and N - 1 more
  bytes, and is reached through a pointer computed at the entry (common/overalign.xl, on the MIR body before
  selection, for every native CPU). The frame, the unwinder and a body without such a local do not change;
  test/unit/local_align.test.xl.
- A frame of 0 bytes has no `sub sp`, and a local no statement names has no slot (from `-O1`).
- The xlang convention (internal) is the same on every arm64 OS: ints/pointers in x0-x7, floats
  in d0-d7, aggregates by the address of a caller copy, aggregate result through x8, stack
  arguments one 8-byte slot each.
- The C convention (conv.xl, `export(c)`, `declare`) follows the OS for stack arguments: Apple
  packs them at natural size and alignment (an HFA aligned to its member), AAPCS64 (Linux, the
  generic OS, Windows) gives every one an 8-byte slot (C.16). test/e2e/c_abi.xl `cStack`/`xlStack` and many_args.xl check both directions.

## System calls

- Each argument of `syscall(nr, args...)` is one register: an integer, `bool`, a value enum, a
  pointer, a function pointer or `nil`. A string literal becomes a `*u8`. Any other type, a `str`
  value among them, is E0708 (lower/call.xl). A 32-bit target passes the low word of a 64-bit
  integer.
- Linux arm64: number in x8 (w8), arguments x0-x5, `svc #0`, result in x0, `-errno` on failure
  (-4095..-1). Numbers from the generic table include/uapi/asm-generic/unistd.h (write 64,
  exit 93, exit_group 94). https://man7.org/linux/man-pages/man2/syscall.2.html,
  https://github.com/torvalds/linux/blob/master/include/uapi/asm-generic/unistd.h
- Linux arm32 EABI: number in r7, arguments r0-r6, `swi 0x0` (`svc #0`), result r0, `-errno`.
  Numbers from arch/arm/tools/syscall.tbl (write 4, exit_group 248). Same man page.
- macOS arm64: number in x16 (class 2 Unix calls as `0x2000000 | n`, e.g. write 0x2000004),
  arguments x0.., `svc #0x80`; carry set means error with a positive errno in x0; the selector
  negates it so `syscall` returns `-errno` on every OS. Apple does not promise this interface
  (libSystem is the stable ABI). https://github.com/apple-oss-distributions/xnu
  (bsd/kern/syscalls.master, osfmk/arm64/...)
- Windows arm64: the numbers change between Windows builds and are not documented; the caller
  owns them (a user decision, 2026-11-17). ntdll's stubs are `svc #number; ret`, so the number must be a
  constant (the lowering folds it, lower/fold.xl) from 0 to 65535; it is also put in x8. Up to
  eight arguments in x0-x7; x0 is the NTSTATUS, unchanged. No e2e program runs it (the DLL that
  holds `svc #0xf` is only linked).

## Objects

- Mach-O: header `MH_MAGIC_64`, `CPU_TYPE_ARM64`, `MH_OBJECT`; one unnamed LC_SEGMENT_64 with
  every section, LC_BUILD_VERSION (macOS 11.0), LC_SYMTAB. Symbols carry one `_` prefix.
  ARM64_RELOC_UNSIGNED 0, BRANCH26 2, PAGE21 3, PAGEOFF12 4, GOT_LOAD_PAGE21 5,
  GOT_LOAD_PAGEOFF12 6; PAGEOFF12 takes the scale from the instruction; addends are in place.
  https://github.com/apple-oss-distributions/cctools/blob/main/include/mach-o/arm64/reloc.h
- ELF64 (aarch64): ELFCLASS64, ELFDATA2LSB, ET_REL, EM_AARCH64 183, RELA only. No symbol
  prefix. Local symbols first, `.symtab` sh_info is the first global. Relocations:
  R_AARCH64_ABS64 257, ADR_PREL_PG_HI21 275, ADD_ABS_LO12_NC 277, LDST8/16/32/64/128_ABS_LO12_NC
  278/284/285/286/299, JUMP26 282 (`b`), CALL26 283 (`bl`), ADR_GOT_PAGE 311, LD64_GOT_LO12_NC
  312. https://github.com/ARM-software/abi-aa/blob/main/aaelf64/aaelf64.rst,
  https://refspecs.linuxfoundation.org/elf/gabi4+/contents.html
- Sections in ELF: `.text` (AX), `.rodata.str1.1` (AMS, entsize 1), `.data.rel.ro` (WA, the
  vtables and tables with pointers), `.data` (WA).
- String literals go to the merged string section (`__cstring`, `.rodata.str1.1`) unless they
  hold a NUL: the linker cuts that section at every NUL and folds equal pieces into one, so
  `"x\x00y"` could come back with other bytes after its first NUL. Those go to SEC_CONST
  (obj `hasNul`, each selector's `literal`; test/unit/nul_literals.test.xl).
- `-g` (ELF and Mach-O): DWARF 5 from what the selector records (common/positions.xl, dwarf.xl,
  native/debug.xl): lines, inlined calls and call frames (`-g1`), variables, globals and types
  (`-g2`); in Mach-O `__DWARF,__debug_*`. The language is C11, since a debugger drops the functions
  of a language it does not know. For Windows the same records become CodeView (common/codeview.xl).
  From `-O1` on a variable has a place only while its value is live (common/varplaces.xl), as location
  lists or S_DEFRANGE_* records; the passes keep which local holds what of it (mir/opt/variables.xl).
  A variable that became a constant is DW_OP_implicit_value or S_CONSTANT. A pointer that
  mir/opt/unborrow.xl took away is shown as the value it pointed to, with the type of that value: `p.x` in
  the debugger, not `p->x`. A pointer to a field is shown as the value of the field; it is not shown when
  the local it pointed into holds no variable of the program.
  `-g` changes no instruction.
  In an arm object the address of code goes against the mapping symbol, with the offset as addend: a
  function symbol would set bit 0 of a T32 address. The objects of a unit
  built with `-g` carry the position table (obj/store.xl); the importer writes their sections.
- ELF32 (arm): ELFCLASS32, EM_ARM 40, REL (RELA is also allowed; REL keeps the addend in the
  instruction or data word), e_flags 0x05000000 (EABI v5) | 0x400 (EF_ARM_ABI_FLOAT_HARD).
  R_ARM_ABS32 2, CALL 28 (`bl`, encoded 0xebfffffe so the REL addend is -8), JUMP24 29,
  MOVW_ABS_NC 43, MOVT_ABS 44, MOVW_PREL_NC 45, MOVT_PREL 46, GOT_PREL 96 (the T32 kinds are
  under "T32"). Mapping symbols `$a` (code, `$t` for T32) and `$d` (data) at offset 0 of each
  section. https://github.com/ARM-software/abi-aa/blob/main/aaelf32/aaelf32.rst
- `.ARM.attributes` (SHT_ARM_ATTRIBUTES 0x70000003): format 'A', an "aeabi" subsection with
  Tag_CPU_arch v7, profile 'A', ARM ISA, Tag_FP_arch VFPv3-D16 and Tag_ABI_VFP_args 1. lld sets
  the output's float ABI flag from Tag_ABI_VFP_args, not from e_flags: without it a shared
  library came out soft-float (0x200) and glibc's armhf loader skipped it.
- AAPCS32 (arm): r0-r3 arguments and result (r0:r1 for 64-bit), r4-r11 callee-saved, r12
  IP, r13 sp, r14 lr, r15 pc; sp 8-byte aligned at public interfaces; a 64-bit core argument
  takes an even register pair (C.3) or an 8-aligned stack slot and is never split; hard float
  passes f32 in s0-s15 and f64 in d0-d7 with back-filling until a VFP argument reaches the stack;
  a memory result goes through an address in r0 and the arguments start at r1; s16-s31 are
  callee-saved. https://github.com/ARM-software/abi-aa/blob/main/aapcs32/aapcs32.rst
- AAPCS32 C convention (`export(c)`, `declare`; arm32 conv.xl): composites go by value. A
  homogeneous float aggregate takes the lowest free run of s or d registers, else the stack (and
  no VFP register after it); any other composite takes 4-byte words in r0-r3 (from an even
  register when 8-aligned), split with the stack while no argument is there yet (C.5), else the
  stack. Results: a composite of at most 4 bytes in r0, an HFA in s0-s3/d0-d3, the rest through
  r0. The caller extends a narrow integer argument to a word. test/e2e/c_abi.xl runs on arm32 in
  Docker (the e2e suite 2b).

## arm32 selector

- Value model: the hottest integer locals live in r4-r10 and the
  hottest float locals in d8-d15 (func.xl `assignHomes`, arm64's use-weight method of regs.xl).
  An integer, bool, pointer or enum of at most 4 bytes takes one core register, a 64-bit integer
  two (any two: each word moves alone), an aggregate parameter one for its address; an f64 takes
  a d register, an f32 the low half of one (s16, s18, ...). A narrow integer or bool is extended
  when it is written (expr.xl `writeHome`, parameters included), so the register holds what a
  store and a load of its slot would give. A local whose address is taken, a memory value, a
  local the landing pad names and every local of a function with a `try` stay in memory; every other MIR local
  but a folded temporary has an fp-relative frame slot. An operand or rvalue leaves its value in
  r0 or r0:r1 (floats as bits), a memory value as its address in r0. expr.xl gives a place as one
  memory operand (`Mem`: base register and displacement): a field adds to the displacement, an
  element's address goes in a scratch register (a simple index in r2, or the register local it is
  in), and a load or store uses it directly. A binary operation takes a right operand that is a
  register local in place and loads a simple one (a constant or a local) into r2:r3 with no push;
  only when both operands need code does the left value wait in `push {r0, r1}`. An encodable
  constant (`modImm`) is an immediate for `+`, `-`, `&`, `|`, `^` (and every 32-bit or narrower
  compare). A narrow result of `&`, `|`, `^`, `%`, `>>` or an unsigned `/` needs no extension.
  See "try" below for the snapshot and the landing pad. r2, r3,
  r12, lr scratch; r4-r10 and d8-d15 hold register locals, and code that borrows them saves them:
  `svc` and the 64-bit atomics (r4-r7), `main`/udivmod64, `asm`. test/e2e/reg_locals.xl.
- Frame: `push {r11, lr}; mov r11, sp; push {r4, ...}` (the core registers of the register
  locals, r12 padding an odd count), `vpush {d8, ...}` (the float ones, one run from d8),
  `movw/movt ip, #frame; sub sp, r11, ip` (the frame counts the saved registers; the slots lie
  under them), epilog `sub sp, r11, #saved; vpop {d8, ...}; pop {r4, ...}` when registers were
  saved, then `mov sp, r11; pop {r11, pc}`. Stack parameters at [fp + 8].
- No integer divide instruction is assumed (`sdiv`/`udiv` are optional in armv7-a): division,
  64-bit shifts, `str ==` and float to 64-bit integer call file-local routines emitted on use
  (xl$udivmod32, xl$udivmod64, xl$lsl64, xl$lsr64, xl$asr64, xl$streq, xl$f2l, xl$f2ul).
- Every address is pc-relative (gen.xl `symAddr`): `movw`/`movt` of the distance with
  MOVW_PREL_NC/MOVT_PREL (addends -16 and -12 in the immediates), then `add rd, pc, rd`. The same
  code links into a static program and a `-shared` library (`-Bsymbolic`, no text relocations);
  the e2e suite 3d loads one with glibc's loader. The address of a symbol that may live in
  another shared object (a declared function without a body, a declared global of another
  module) is loaded from its GOT slot: `ldr rd, [pc, #0]; b +0; .word A; add rd, pc, rd;
  ldr rd, [rd]`, the word R_ARM_GOT_PREL (A = -12, -8 in T32). test/e2e/got_lib.xl.
- **T32** (a `thumbv7` triple): the selector writes A32 words, and index.xl `toThumb` rewrites
  each into exactly one 32-bit T32 word after the labels are patched, so labels, fixups and
  relocation offsets keep their places (encode/thumb.xl `thumbWord`). An instruction with only a
  16-bit form (`bx`, `blx`, `svc`, `add rd, pc`, `mov pc, rm`) is followed by a 16-bit `nop`; a
  conditional data operation becomes `it <cond>` and its 16-bit form. Branches get their T32
  distance (from the branch + 4); pc-relative `movw`/`movt` addends grow by 4, and the GOT word
  above too. The selector stays inside what T32 can encode: sp is written only by `mov` or by
  an add/subtract from sp, no `rsc` (encode `negate64`), no register-shifted operand outside a
  move (encode `orrShifted`), a negative load/store offset reaches 255, and `modImm` refuses a
  value T32 cannot encode. The object gets `$t`, odd STT_FUNC values, Tag_THUMB_ISA_use 2 and
  R_ARM_THM_CALL 10, THM_JUMP24 30, THM_MOVW_PREL_NC 49, THM_MOVT_PREL 50.
  test/native/thumb.xl checks the words against llvm; the e2e suite runs the arm32 programs
  as thumbv7 in Docker.
- Atomics: `ldrex`/`strex` loops for 4 bytes, the `b`/`h` forms for 1 and 2 bytes (a narrow
  CAS compares the zero-extended value), `ldrexd`/`strexd` on r0:r1 for 8 bytes (call.xl
  genAtomic64); `dmb ish` around each, `clrex` when a CAS fails.
- Float to 64-bit integer: no VFP instruction, so xl$f2l/xl$f2ul (data.xl) convert the f64 bits
  (an f32 is widened first), rounding toward zero and saturating like arm64 `fcvtzs`/`fcvtzu`;
  NaN gives 0.
- f32 operands: the second goes to s1, the register the operation names (test/e2e/f32_ops.xl).
- `__builtin_asm` (asm.xl): `reg` operands take r0-r3, then r12 (five at most), skipping the
  named and the clobbered ones. No expression value lives in a register across the template; a
  named operand or a clobber in r4-r10 (where register locals live) is saved around it (`push`,
  r12 as the 8-byte pad), and so is a clobber in d8-d15 (`vpush` of the run from the lowest to
  the highest), fp, sp and pc cannot be operands or clobbers, and any other r4-r11, d8-d15 or
  sp write is the template's own care (test/e2e/asm_clobbers.xl). arm64 saves a named x19-x28 operand the
  same way (it may hold a local); x18 and x29 cannot be operands there. An operand passes one
  word (the low word of a 64-bit value; a 64-bit output gets a zero high word). The A32 subset is
  listed in the file header; anything else is reported as an error (test/e2e/inline_asm.xl).
- **try:** the snapshot (the `[usize; 32]` try local) holds 4-byte words: 0 the catch address
  (gen.xl `labelAddrTo`: `movw`/`movt` of the pc-relative distance, patched in index.xl), 1 sp,
  2 fp (r11), 3..9 r4-r10, then d8-d15 at bytes 40..103 (the callee-saved registers, AAPCS32
  5.1.1 and 5.1.2.1). stmt.xl `genTry` writes it and calls unwind(1). The frame record is
  [fp] = the caller's fp, [fp + 4] = the return address. A function with a pad gets one after its
  cold blocks: `movw/movt ip, #frame; sub sp, r11, ip`, the pad's blocks, unwind(2), `udf`. The
  unwind table holds a (function, pad) pair per function (pad 0 for none). The stdlib unwinder
  (std/runtime/unwind.xl) reads this snapshot; test/e2e/try_panic.xl uses no stdlib, so it carries
  an unwinder of its own, and runs on arm32 in Docker.
- 64-bit integer to float: no VFP instruction, so hi * 2^32 + lo, each half converted exactly
  (lo through s4: s2 lies under d1, which holds hi; test/e2e/int64_to_float.xl).

## Entry and boot

- Every whole-program object defines `_xl_initAll`, `_xl_finiAll` and the C `main(argc, argv)`
  stub that runs init, the `@entry` function (symbol `xl$entry`), fini, and returns the result.
- One link may hold several xlc objects, and it keeps one copy of `_xl_initAll` and
  `_xl_finiAll` (the strong one of the program, else one weak one), so the two do not call the
  hooks of their own object: they walk the hook table of the image (data.xl `emitHookTable`,
  `emitWalker`), so the hooks of every xlc object in it run. Each object has the file-local
  `xl$initHooks` and `xl$finiHooks`, a pair of their addresses, and one table word (obj
  SEC_HOOKS) that points at the pair. `_xl_initAll` calls the init function of each non-zero
  entry forward, `_xl_finiAll` the fini function backward. Order: the hooks of the objects a
  program links run before its own, as a module's run after its imports, and their fini hooks
  after; the objects without an `@entry` run in link order. test/e2e/two_libs.xl.
- The table on Windows: grouped `.rdata$` sections ("Windows arm64", Hook table).
- The table on ELF: the section `xl_hooks` (alloc, write), one pointer per object in link order.
  Its name is a C identifier, so the linker defines `__start_xl_hooks` and `__stop_xl_hooks`
  around it in each image (an executable or a shared object); the walkers reference them as
  hidden undefined symbols (STV_HIDDEN), so each image walks its own table. xlc programs have
  their own `_start` and no C library start-up, so nothing walks `.init_array`; the table is
  walked by xlc's own code.
- The table on Mach-O: the section `__DATA,__xl_hooks`, S_ATTR_NO_DEAD_STRIP (nothing names the
  entries, so a dead-stripping linker would drop them). The linker defines its bounds per image as
  `section$start$__DATA$__xl_hooks` and `section$end$__DATA$__xl_hooks`, written without the `_`
  prefix (macho writer).
- ELF and Mach-O keep link order, so the program's own word is 0, and its strong walkers call its
  own hooks after the table (`_xl_initAll`) or before it (`_xl_finiAll`). The weak walkers of a
  library object walk the table only.
- macOS: the linker loads libSystem; dyld calls `main` through LC_MAIN. The kernel refuses static
  arm64 executables, so there is no `_start` on macOS.
- Linux and the generic OS: the object also defines a **weak** `_start`: the kernel enters with
  sp 16-aligned at argc, then argv, NULL, envp, NULL, auxv
  (https://github.com/torvalds/linux/blob/master/fs/binfmt_elf.c create_elf_tables). `_start`
  clears x29/x30, calls `main(argc, argv)`, then `exit_group(result)`. With `--crt` the C
  library's crt1 `_start` is strong and wins.
- A shared library runs its hooks when it is loaded: ELF through DT_INIT/DT_FINI (`_xl_initAll`,
  `_xl_finiAll`; glibc runs them, musl on aarch64 runs only DT_INIT_ARRAY), Mach-O through
  `__xl_dylibInit` in `__mod_init_func` (data.xl: it runs `_xl_initAll`, then registers
  `_xl_finiAll` with `__cxa_atexit(fn, NULL, &__dso_handle)`, since Mach-O has no fini entry;
  dyld runs it at unload, `exit` at process end), Windows through
  `_DllMainCRTStartup`. Each runs the hooks of every object in that library, and only those: its
  walkers read its own table. The e2e suite section 3d checks both hooks on the host OS, and
  two_libs_host.xl a library made of two objects.
- The boot symbols `_xl_initAll`, `_xl_finiAll` and (Mach-O) `_xl_dylibInit` are hidden (obj
  `Sym.hidden`; Mach-O N_PEXT, ELF STV_HIDDEN): the objects of one link share them, the image does
  not export them. A dylib that exported its weak hooks had its call to `_xl_initAll` bound by dyld
  to the strong one of an xlang host, so the host's hooks ran instead of its own (test/e2e
  dylib_hooks.xl).
- Exports: an ELF shared object and a Mach-O dylib export every global definition of every object
  in them. A DLL exports only what is named: each object of a library (a program without an
  `@entry`) names its `export(c)` functions and globals (these with `,DATA`) with
  ` /EXPORT:<symbol>` linker directives in a
  `.drectve` section (IMAGE_SCN_LNK_INFO | IMAGE_SCN_LNK_REMOVE; native/index.xl `markExports`,
  coff writer), so a DLL exports those of the objects added to the link too. The symbol is spelled
  as in the object (i386 `_name`): the PE linker, as lld-link in MSVC mode, exports `_name` as
  `name`. A program object names none; a program linked with a library object exports that
  library's functions and writes no import library.

## Unwind table

- Each object has a (function, landing pad or 0) pair of addresses per function of its code, so a
  panic can run the cleanups of the functions it unwinds. `__builtin_unwindPads()` is the start of
  the pairs of the image and `__builtin_unwindPadCount()` their number.
- A program may be many objects (`--incremental`, `--unit`, linked xlc objects), and the unwinder is
  in one of them. So the pairs are in a section of their own that the linker joins: `xl_pads` (ELF),
  `__DATA,__xl_pads` (Mach-O), `.rdata$xlpdm` (COFF). The bounds come from the linker as for the hook
  table; on COFF from a pair of zeros in `.rdata$xlpda` and one in `.rdata$xlpdz` of each object that
  reads the table (native/pads.xl, native/bounds.xl). The count is the size between the bounds
  divided by that of a pair.
- A program made of one xlc object has no table when nothing in it reads the bounds.
- A generic instance in two objects has two pairs with one function address, that of the copy the
  linker kept: the first. A reader takes the first pair of an address.

## Backtrace table

- With `--backtrace=on` (the default), at every level and without `-g`, each object has a block that
  names its functions and the source line of their code, inlined calls included
  (common/backtrace.xl, native/backtrace.xl). `__builtin_backtraceStart()` and
  `__builtin_backtraceEnd()` (`*u8`) are the bounds of the blocks of the image. With
  `--backtrace=off` there is no block and both are nil.
- A program made of one xlc object gets no block when nothing in it reads the bounds.
- The blocks are in the section `xl_trace` (ELF), `__DATA,__xl_trace` (Mach-O) or `.rdata$xltrm`
  (COFF). The bounds come from the linker as for the hook table; on COFF from a zero word in
  `.rdata$xltra` and one in `.rdata$xltrz` of each object that reads them.
- Size: about a quarter of the code (the compiler at `-O2` on arm64: 1.1 MB for 4.8 MB).
- A block is aligned to a pointer. Every field is little-endian, every offset counts from the block:

```
u32      size of the block in bytes, a multiple of the pointer size
u32      number of functions
u32      offset of the texts
u32      0
         per function: its address (a pointer), the size of its code (u32), the offset of its
         numbers (u32)
         the numbers, then the texts, then zeros
```

- Between two blocks there may be zero words: a reader that finds size 0 steps one pointer on.
- A text is its length (LEB128) and its bytes. The numbers of a function are unsigned LEB128, and a
  text in them is its offset in the texts: the name; the count of files and their paths; the count
  of inlined calls, each with the enclosing call (0 none, else 1 + index), the name of the inlined
  function, the file (an index) and the line of the call; the count of rows.
- A row is 2 * (bytes since the row before) + `moved`; when `moved` is 1, the file (an index) and
  the inlined call the code is in (0 none, else 1 + index); then the line difference, zigzag (an
  odd `d` is -(d + 1) / 2, an even one d / 2). A function starts at byte 0, file 0, no inlined call,
  line 0. A row holds until the next one.
- To name a frame: take the return address less 1 (a call may be the last code of its row), find the
  function that holds it and the last row at or before it. Its line is in the innermost inlined
  call; the frames above it are that call's line in the enclosing one, up to the function itself. On
  a T32 target clear bit 0 of the return address and of the function's address first.
- A function with no source position (compiler glue) has a name and no row.
- test/e2e/backtrace.xl is a reader with no stdlib.

### Names of source files

- The table, and the site of a `--test` test (docs/tests.md), name a file the same way on every host
  and hold no path of the machine that built the program. `Compilation.nameOf`
  (src/session/compilation.xl) is the one place that makes the name.
- A file below a module root (`-M NAME=DIR`) is `NAME/PATH-IN-IT`: `std/collections/vec.xl`. A file of
  a unit is named the same way.
- Another file of the program, when the root file is given by a relative path, is named as the
  command line and the imports spell it, with `.` and `x/..` resolved: `src/net/f.xl`.
- When the root file is given by a full path, files are named from its directory: `main.xl`,
  `net/f.xl`, `../lib/y.xl`. A file on another drive (Windows) is named by its file name.
- The separator is `/`.
- The message of a failed contract names a file by its module key (src/lower/contracts.xl).
- Diagnostics keep the path of the file. So does the debug data of `-g`, which a debugger needs: DWARF
  has the paths of the files (of a unit, full ones) and the current directory, CodeView full paths.
  A program built with `-g` therefore holds paths of the machine that built it; its backtrace table
  is the same as without `-g`.

## Switch dispatch

- MIR has no multi-way branch: a `switch` or `match` on an integer or enum tag is a chain of
  `subject == value` compares (src/lower/control.xl). The selectors find the chains and emit a
  dispatch in their place (common/switch.xl). The MIR does not change.
- Only at `-O1` and up. A 64-bit subject stays a chain on i686 and arm32.
- A repeated value keeps its first case. The values are sorted and cut into runs; the limits are the
  `SW_` constants of common/switch.xl:
  - A run of at least 4 values, at most 4 slots per value and at most 1024 slots is a jump table.
  - More than one run, or more than 3 single values, are split in halves by a less-than test (a
    balanced tree); up to 3 single values are compared one after the other.
  - A chain with no jump table and fewer than 8 values stays as it is.
- A jump table: one unsigned range check of `subject - min`, then a jump through an entry. An entry
  is 32 bits: the byte distance to its target from the table (arm64, x86-64) or from the address
  the sequence takes from pc (arm32, i686). The code is position independent and needs no
  relocation. The table is in the text section, right after the jump.
- The entries are written once every label has its place (`patchTables` of each isel/index.xl). The
  T32 rewrite (`toThumb`) leaves them alone.
- The compares of a dispatch become no select (common/select.xl, `dispatch`).
- test/e2e/switch_dispatch.xl covers the cases above.

## Linking

- Static libraries (`--emit=static`) are written by xlc itself on every OS (src/link/archive.xl,
  docs/linker.md); no archiver is run.
- Every output is linked by xlc's own linkers (src/driver/link.xl, src/link, docs/linker.md); no
  system tool runs. `--link-arg` takes only `-LDIR`, `-lNAME`, `-Wl,-rpath,DIR` (not Windows),
  `/libpath:DIR` and some options of link.exe (Windows; docs/linker.md) and input file paths; any other option
  is an error.
- macOS: a program and a dylib are linked by the Mach-O linker (src/link/macho.xl), arm64 and
  x86-64, `@library` imports included. `@library("System")` and its parts (`c`, `m`, `pthread`,
  `dl`) add no load command: libSystem is loaded anyway. `--crt` loads the SDK's libc++, binds
  the names no library is named for by flat lookup, and writes `__unwind_info` from the objects'
  `__compact_unwind`, so C++ code with exceptions runs (test/e2e/crt_cxx.xl).
- Linux and the generic OS: a static program and a shared library are linked by the ELF linker
  (src/link/elf.xl; a library as with `-Bsymbolic`, DT_INIT `_xl_initAll`, DT_FINI
  `_xl_finiAll`, the SONAME its file name), `@library` imports included. Works from any host: no
  C library, no sysroot. -Bsymbolic binds the library's own symbols inside it: the selector
  reaches them pc-relative (`adrp`), which a loader cannot redirect to another object's
  definition. The SONAME keeps a program's DT_NEEDED free of the build path. `--crt` needs a
  Linux host: the program is dynamic and links the host's C library (docs/linker.md, ELF,
  "Dynamic programs"); the C library's crt1 `_start` replaces ours.
- Windows: a program and a DLL are linked by the PE linker (src/link/pe/), which writes the
  import tables, the export directory and a DLL's import library itself, and reads static and
  import libraries, for x86-64, i686 and arm64; `--crt` links the MSVC CRT, static or dynamic
  ("Windows arm64", `--crt`).
- Docker runs the results here: `docker run --rm --platform linux/arm64 -v DIR:/w busybox /w/prog`
  (`linux/arm/v7` for arm32).
  OrbStack quirk: the first exec of a bind-mounted file inside `sh -c` may say "not found"; run
  the binary as the container command.

## Windows arm64

Sources: PE Format, https://learn.microsoft.com/en-us/windows/win32/debug/pe-format; Overview of
ARM64 ABI conventions, https://learn.microsoft.com/en-us/cpp/build/arm64-windows-abi-conventions;
ARM64 exception handling, https://learn.microsoft.com/en-us/cpp/build/arm64-exception-handling.

- COFF object: 20-byte file header (Machine 0xAA64, NumberOfSections, TimeDateStamp 0,
  PointerToSymbolTable, NumberOfSymbols counting aux records, SizeOfOptionalHeader 0,
  Characteristics 0), 40-byte section headers, raw data, 10-byte relocations (VirtualAddress,
  SymbolTableIndex, Type u16), 18-byte symbol records, then the string table (u32 total size
  including itself, offsets count those 4 bytes). A name over 8 bytes is 4 zero bytes plus its
  string table offset. A section with more than 0xfffe relocations has NumberOfRelocations
  0xffff, IMAGE_SCN_LNK_NRELOC_OVFL (0x01000000), and the real count (that entry included) in
  the VirtualAddress of a first, type 0 relocation (the xlc image for arm64 has more than
  65535 in `.text`).
- Sections: `.text` CNT_CODE|MEM_EXECUTE|MEM_READ (0x60000020), `.rdata` (literals and SEC_CONST)
  CNT_INITIALIZED_DATA|MEM_READ (0x40000040), `.data` adds MEM_WRITE (0xC0000040); alignment
  IMAGE_SCN_ALIGN_* = (log2 + 1) << 20 (objects only, at most 8192). No `.bss` kind is produced.
- Symbols: storage class EXTERNAL 2, STATIC 3 (locals and section symbols), WEAK_EXTERNAL 105;
  Type 0x20 for functions. Each section has a STATIC section symbol with a format-5 aux record
  (Length, NumberOfRelocations, NumberOfLinenumbers, CheckSum, Number, Selection). A weak
  definition `x` is written as the WEAK_EXTERNAL `x` with a format-3 aux record (TagIndex,
  Characteristics IMAGE_WEAK_EXTERN_SEARCH_ALIAS = 3 from winnt.h) that names a defined EXTERNAL
  default; a strong definition elsewhere wins. lld-link (and link.exe, LNK1227) refuse two weak
  externals of one name whose defaults differ, and any number of objects of a link may hold the
  boot hooks, so the default of a code definition is the same `.weak.x.default` in every object:
  the COMDAT symbol of a section `.text$mn` of its own (IMAGE_SCN_LNK_COMDAT 0x1000, Selection
  IMAGE_COMDAT_SELECT_ANY = 2) that holds one jump to the definition (x86 `jmp rel32` REL32,
  arm64 `b` BRANCH26, against the STATIC `.weak.x.body` at the definition, no addend: lld-link
  ORs the BRANCH26 distance into the field instead of adding it, so an offset in place against the
  `.text` section symbol jumped to the wrong place). The linker keeps one copy. A data definition (none is emitted) keeps the LLVM form
  `.weak.x.default.<g>`, `g` the first strong global of the object, at the definition.
- A section name over 8 bytes is `/` and the decimal string table offset (`.rdata$xlhka`).
- Relocations: ADDR64 0x0E (8 data bytes, addend in place), BRANCH26 0x03 (`b` and `bl`),
  PAGEBASE_REL21 0x04 (`adrp`), PAGEOFFSET_12A 0x06 (`add`), PAGEOFFSET_12L 0x07 (`ldr`/`str`,
  scale from the instruction). Others in the spec: ADDR32 0x01, ADDR32NB 0x02, REL21 0x05,
  SECREL 0x08, SECREL_LOW12A/HIGH12A/LOW12L 0x09-0x0B, TOKEN 0x0C, SECTION 0x0D, BRANCH19 0x0F,
  BRANCH14 0x10, REL32 0x11. Addends are carried in the patched instruction or data, as Mach-O,
  except BRANCH26: its field must hold 0 (lld-link ORs the distance in).
- No GOT: an R_GOT_* access of `x` (a declared global or the address of a declared function) is
  written against `__imp_x`, the import address slot; `adrp` + `ldr` of it loads the address.
- ABI vs AAPCS64: x18 is the TEB pointer in user mode and must never be written (the selector
  never uses x18 on any OS); x29 must point at the {x29, x30} record (always kept here); the 16
  bytes below sp are reserved, no red zone; sp 16-aligned with alignment faults enabled; non-variadic
  parameter passing is AAPCS64; variadic calls use no FP/SIMD registers, all arguments go as if on
  a stack whose first 64 bytes are x0-x7 (not implemented: no variadic C calls are emitted).
- Stack probes: Windows commits a stack page by page, when the page above the last one is touched, so a large
  frame touches each of its pages in order. A function with a frame of 3584 bytes or more (`PROBED_FRAME`)
  calls a probe behind its own code, with the contract of `__chkstk` (x15 = size / 16; x16 and x17 change), and
  then does `sub sp, sp, x15, lsl #4` (arm64/isel/probe.xl). The unwind data has the call as a `nop` and the
  `sub` as `alloc_l`. The probe has no unwind data: to Windows it is a leaf. i686 has the loop behind the
  function too, reached by a jump from the place of `sub esp` (i686/isel/probe.xl).
- Stack cookie (`--gs`, all Windows targets, not for the kernel; common/cookie.xl): a body that takes the address of a
  local array, of an element of one or of a value with an array in it stores `__security_cookie` xor the frame pointer
  above its locals, and its locals with an array lie above the others. Before the epilog it compares the two, and a difference ends the process with the fast fail 2.
  Array accesses of xlang are checked, so other bodies need none. Such a body has no tail call (common/tail.xl).
- System calls: see "System calls" (a constant number, `svc #number`).
- Entry: `mainCRTStartup` (data.xl `emitWinStart`): argc/argv from the `register(args)`
  function when present, else 0/NULL; calls `main` (init, entry, fini) and passes the result to
  kernel32 `ExitProcess`, called through the import thunk.
- DLL entry: the weak `_DllMainCRTStartup(hinst, reason, reserved)` (data.xl `emitDllMain`),
  only in an object without an `@entry` (a program is never a DLL), runs
  `_xl_initAll` on DLL_PROCESS_ATTACH (1), `_xl_finiAll` on DLL_PROCESS_DETACH (0) and returns
  TRUE. https://learn.microsoft.com/en-us/windows/win32/dlls/dllmain
- Hook table (all Windows targets; "Entry and boot" has the common part): each object's pointer
  to its pair is in the grouped section `.rdata$xlhkm` (`$xlhkp` for the object with the
  `@entry`), with a 0 word in `.rdata$xlhka` and one in `.rdata$xlhkz`. The linker merges
  `.rdata$*` into `.rdata` sorted by the part after `$`, the objects of one group in link order,
  so from its own `$xlhka` word to its own `$xlhkz` word every object sees the entries of all,
  and the program's entry comes after those of the objects it links.
- Link: xlc's own PE linker ("Linking"): entry `mainCRTStartup`, 8 MiB of stack reserved
  and 4 KiB committed, the image's time stamp a hash of its content (the same
  objects link to the same bytes), the import tables of kernel32 and every `@library` DLL
  written directly, so no Windows SDK is needed and any host links. A DLL's entry is
  `_DllMainCRTStartup`; its exports are the `/EXPORT` directives of the objects ("Entry and
  boot", Exports), and its import library is written next to it.
- Unwind data, x86-64 (x86_64/isel/winunwind.xl): a `.pdata` entry (begin, end, record; three ADDR32NB
  words) per function, from its prolog on, and an UNWIND_INFO in `.xdata`; functions with equal records
  share one. Spec: https://learn.microsoft.com/en-us/cpp/build/exception-handling-x64.
  - The saved registers lie directly under rbp (func.xl `placeWinSaves`), because a save's offset is
    unsigned from the frame base and the base is at most 240 bytes under rbp. The establisher frame a
    handler gets is therefore rbp - 16 * FrameOffset, not rbp.
  - Codes, by falling prolog offset: SAVE_XMM128 and SAVE_NONVOL at the end of the prolog, SET_FPREG and
    ALLOC of the base at 4 (after `mov rbp, rsp`), PUSH_NONVOL rbp at 1.
  - The boot stubs and hooks have records too. The runtime routines, `xl$chkstk` and the import thunks
    push nothing and move no rsp: leaves, with no record.
  - With a registered `personality` (common/seh.xl, x86_64/isel/seh.xl) a function with a `try` or a landing pad has a
    record of its own, `xl$xdata$N`, with EHANDLER and UHANDLER, that function as the handler and the data
    it reads: the way from the establisher frame to rbp, the pad, and per `try` its state word, id, message
    buffer and landing address. The header of common/seh.xl has the layout. No snapshot and no pad table is made.
    - A `try` is one store of its id in its state word, and leaving it one store of 0. The prolog clears
      the state words.
    - The landing pad is a function of its own with its own entry, called by the handler with the
      establisher frame, in the xlang convention. It shares no block with the body.
    - RtlUnwindEx gives the callee-saved registers back, so a `try` saves no xmm register for it.
    - Without a registration the mechanism of the other targets is used ("try" below).
    - i686 (i686/isel/seh.xl) has no records to name a handler in: the prolog links a registration record `{ next,
      handler, data, ebx, esi, edi }` of the frame into the chain at fs:[0], and the epilog takes it out. `data` is the
      address of the same words, with absolute addresses. The handler unwinds with RtlUnwind, sets ebp and jumps to
      the landing address. The object lists the handler in `.sxdata` (obj Sym.handler).
    - A landing pad has a symbol, `xl$pad$seh$N`, so that `/guard:cf` takes it for a target of a call.
  - test/unit/win_unwind_info.test.xl, test/e2e/win_unwind.xl, test/e2e/win_seh.xl,
    test/e2e/win_seh_try.xl.
- Unwind data, arm64 (arm64/isel/winunwind.xl): every generated function and boot stub gets an `.xdata`
  record (header, one scope per epilog, a tail call's included, unwind codes: alloc_s/m/l, set_fp,
  save_reg/save_freg, save_fplr_x, end) and a `.pdata` entry of two ADDR32NB words (the function's prolog,
  record). Spec: https://learn.microsoft.com/en-us/cpp/build/arm64-exception-handling.
  - The callee-saved registers lie above the frame record, from x29 + 16, where the unwinder reads them
    after set_fp: a call with stack arguments lowers sp, and changes nothing. The other systems keep them at
    the bottom of the frame.
  - With a registered `personality` (common/seh.xl, arm64/isel/seh.xl) `try` and the landing pads work as on
    x86-64. The establisher frame is the sp at the entry of the function. The landing pad reads the frame
    through x28, which holds the sp of the body; an `asm` in it that changes x28 is refused.
- `--emit=driver` (data.xl `emitWinDriver`, on i686 `emitDriver`): the object defines `GsDriverEntry`, which
  runs `_xl_initAll`, calls the `@entry` function with the DRIVER_OBJECT and the registry path and returns
  its NTSTATUS. After an error it runs `_xl_finiAll`, since the system calls no unload routine then.
  After a success it keeps the DriverUnload the program set and puts `xl$driverStop` in its place, which
  calls the kept routine, then `_xl_finiAll`. Without a DriverUnload it sets none: such a driver cannot be
  unloaded. `@entry` and `@init` functions without a `@section` go into `INIT`. On i686 the entry and
  `xl$driverStop` are `stdcall`, and so is the DriverUnload they call.
- The rules of the kernel (`target.kernel`: a driver, and `--kernel` with `--emit=obj|static|unit`): a
  `syscall`, a `@threadLocal`, a `--cpu` with AVX and a frame over 12288 bytes (`KERNEL_STACK`) are errors.
  Where other targets trap (a failed check without a `panic` role, code that must not run) the code is a fast
  fail: `int 0x29` with 7 in ecx, `brk 0xF003` with 7 in w0, bug check 0x139. The absolute
  symbol `@feat.00`, which every COFF object holds, has the bit 0x40000000 here (and on i686 the bit 1: the
  handlers of the object are in its `.sxdata`). A driver is built without `--import std`: the roles of xl-std
  allocate and print through user mode, and its vtables keep such code in every program.
- `--crt` (all Windows targets, programs only): the object defines no `mainCRTStartup`, only
  the C `main(argc, argv)` (x86-64: Win64 `main`, data.xl `emitWinMain`, which saves rdi and
  rsi; i686: the cdecl `_main`; arm64: the AAPCS64 `main` it always has). The driver links the
  MSVC CRT, `static` or `dynamic`, then every `/DEFAULTLIB` library its objects name, found in
  the `/libpath:` and `-L` directories and the sysroot or LIB (docs/linker.md, PE/COFF). The
  CRT's `mainCRTStartup` (exe_main.obj of libcmt or msvcrt) is the entry: it initializes the
  CRT, calls `main` with the real argc/argv and passes the result to `exit`. A weak
  `mainCRTStartup` of ours would not do: a linker loads no archive member for a weak external,
  so ours would stay. With `--emit=shared` the entry is the CRT's
  `_DllMainCRTStartup`, and the linker gives it our weak function of that name as the `DllMain` it calls, so the
  hooks run in a started CRT (`runtimeStartsDll` in link/pe/input.xl). An object with a `DllMain` of its own is refused.
  test/e2e/win_crt_dll.xl has it. The e2e suite 3c-x86 links exit.xl with `--crt` for
  x64, arm64 and i686, checks that the image imports what the CRT needs, and runs it: x64 and
  i686 on Windows, arm64
  on Windows on Arm. The libraries come from XLC_WIN_CRT (an xwin splat), else on Windows from
  the Visual Studio vswhere finds and the newest Windows 10 SDK (the CI runners), else for x64
  from LIB. A stdlib program links too (macOS, xwin).
- Imported data: a `declare global x` is defined in another image, on Windows the one `@library` names, when it
  has one (without an import library then); every selector reaches it
  through its GOT access, which COFF turns into the import slot `__imp_x` (i686:
  `mov eax, [__imp__x]`, DIR32). The writer then emits no record for `x` itself when nothing else
  refers to it: the import library of a DATA export defines only `__imp_x`, and a linker reports
  every undefined record. A DLL exports its `export(c)` globals with `/EXPORT:x,DATA`.
  test/e2e/win_data.xl with win_data_lib.xl (3c-x86, all three targets, link-only off Windows;
  CI runs it on windows-amd64 and windows-11-arm, all three exit 42).
- Imported addresses in global initializers (src/codegen/common/imports.xl): PE has no data
  relocation against another image, so a constant word holding `&x`, `&x[i]` or `&x.f` of a
  declared global is left 0 in the object; the global goes to writable data even when `const`;
  and the root object's init hook (`xl$initHooks`) stores the address read from `__imp_x`, plus
  the offset, before it calls any `@init` function. The words are found by walking the
  initializers the way `writeConst` lays them out (struct, tuple and array literals, interface
  values, casts). The hooks of linked objects run first, so their `@init` functions see 0 there.
  test/e2e/win_data.xl (`answerAt`, `answerRef`) checks that no relocation names
  `winDataAnswer` itself.
- Checked by CI: the e2e suite runs on windows-11-arm, where 3c runs exit, packs, many_args,
  try_leave, try_panic, entry_args, win_api and c_abi natively; the DLL of shared_init.xl is only
  linked and checked.

## x86-64 and i686

Sources: Intel SDM Vol. 2 (encodings), https://www.felixcloutier.com/x86/ (opcode maps); the
System V AMD64 psABI, https://gitlab.com/x86-psABIs/x86-64-ABI; the i386 System V ABI
(https://www.sco.com/developers/devspecs/abi386-4.pdf); the PE Format (COFF) and the x64/x86
calling conventions of Microsoft; llvm-mc checks for every encoding (test/native).

- **Encoder** (x86/encode): one encoder for both modes. `size` is the operand width (1, 2, 4,
  8); a byte operand in registers 4..7 gets a REX prefix (spl..dil), so the i686 selector uses
  only al..bl for byte operands. RIP as a Mem base is `[rip + disp32]` in 64-bit mode and the
  absolute `[disp32]` in 32-bit mode.
- **Assembler** (x86/asm): `__builtin_asm` templates in Intel syntax, both modes. ah..bh are
  byte registers 4..7 in an instruction with no REX prefix (the assembler passes them to the
  encoder as 20..23, whose low three bits are the register and which take no REX); an
  instruction that also names r8..r15, spl..dil, a 64-bit register or an r8..r15 address
  register is refused, and so are spl..dil in 32-bit mode. Not yet: shld/shrd, SSE and x87
  mnemonics, symbols. test/native/x86_asm.xl, test/unit/x86_asm_names.test.xl.
- **`asm` operands** (x86_64/isel/asm.xl, i686/isel/asm.xl): a named operand or clobber may name a
  general register at any width (`"eax"`, `"ax"`, `"al"`, `"r9d"`, `"sil"`; on i686 eax..edi and
  their 16- and 8-bit parts), never the stack or the frame pointer. A clobber of ah..bh is one of
  rax..rbx; an operand cannot be ah..bh. The clobbers "memory" and "cc" change nothing; any other
  name that is no register of the mode is an E0714 error. `{k}` is the name the
  operand gave, or the full-width name for `reg`; `{k:l}`, `{k:x}`, `{k:e}`, `{k:r}` (x86-64)
  pick 8, 16, 32, 64 bits (x86/asm expandTemplate). An input fills the whole register, sign- or
  zero-extended by its type; an output takes the low bits up to the narrower of the operand and
  the place, extended by the place's type (into edx for an i686 64-bit place). A clobbered
  register takes no `reg` operand, and a named or clobbered callee-saved one is pushed around the
  template. test/e2e/asm_widths.xl (cpuid with 32-bit operands) and test/native/x86_asm.xl.
- **Value model:** every MIR local but a folded temporary in a frame-pointer slot; an operand or
  rvalue in rax (x86-64) or eax (edx:eax for 64-bit values on i686); floats in xmm registers (i686: xmm0; it
  returns a float result in st0 at the C boundary only). Frames keep `push rbp; mov rbp, rsp`.
  Calls keep the stack 16-byte aligned (x86-64 all OSes, i686 Linux); the pushed depth is tracked
  statically. x86-64 register locals: the allocator of arm64 (common/regalloc.xl, see "arm64
  calling convention and registers") gives rbx and r12-r15 to integer locals and to the address of
  an aggregate parameter; the prolog saves the ones used in frame slots
  (x86_64/isel/func.xl `assignRegs`). A local whose range crosses no call may take r8, rsi or rdi,
  first the one it arrives in as a parameter or leaves in as an argument; the parameters and the
  register arguments then move as one parallel move (func.xl `moveAll`, call.xl `lateArgs`), and the
  runtime routines write only rax, rcx, rdx, r10, r11, xmm0 and xmm1. rax, rcx, rdx, r10 and r11 hold
  no local. A local the landing pad names stays in memory. A
  function with a `try` or an `asm` template keeps every local in memory (a template may write rbx
  unnamed, test/e2e/asm_widths.xl).
  A float local whose range crosses no call takes one of xmm2-xmm13 (`xmmSet`); one that crosses a
  call stays in memory, as no xmm register is callee-saved in SysV. On Windows xmm6-xmm15 are
  callee-saved in both conventions: they hold any float local, the prolog saves the used ones as 16
  bytes (`movups`), a function with a `try` saves all of them because a caught panic skips the
  epilogs below it (not with a `personality`, "Unwind data, x86-64"), and xmm2-xmm4 hold the locals that cross no call. The registers no local has
  keep a left side that waits (gen.xl `holdXmm`); xmm0 and xmm1 are scratch. x86_64/isel/float.xl
  computes an operation in the register of its destination, a right side that is a register, a slot
  or a simple place in place, and a compare as one `ucomis` before the branch (`==` and `!=` test the
  parity flag too: a NaN sets it). The xlang convention still passes and returns a float as its bits
  in general registers.
  On x86-64 (x86_64/isel/expr.xl) an operand that is a register local is used in place, a constant
  is an imm32 where it fits, and a frame local, a simple place and an operation on one with an
  immediate or a register local are computed straight in rcx; only when both operands need more
  code does the left one wait, in r9, which no local takes, then in r8, rsi and rdi where no local of
  the function has them, then on the machine stack (gen.xl `hold`). An operation that commutes and a compare then take the operands the
  other way round. `genPlace` gives a place as one
  memory operand: base the frame pointer, a register local or a scratch register, index a
  register local or rcx. `genInto` computes a copy, a load, an integer conversion or an integer
  operation in the register of its destination. On i686 (i686/isel/expr.xl) a place is one memory
  operand too: a simple index (a constant or a local's home) loads straight into ecx, and a complex
  one waits in a frame temporary only when the base is a register. A 64-bit add, sub, and, or, xor
  or compare takes a simple right operand as an imm32 or a memory operand; a 32-bit or narrower one
  as an imm32, a memory operand (32 bits only) or ecx. A store whose place needs no register but
  ecx (`storeInPlace`) leaves the value in eax[:edx]; any other operand is staged in a frame
  temporary. A select
  (common/select.xl, as on arm64) of one or two locals on x86-64 becomes the flags, the values and
  `cmov` (or `setcc` for 1 and 0). A value is in its own register or is loaded by what leaves the flags
  alone; a sum of locals and constants is one `lea` (`sumOf`). After `a &&` only a value with no sum and
  only one local is selected: the branch on `a` stays (test/unit/select_sums.test.xl). The `jmp` of a `return` to an epilog that follows is left out.
- **Peephole pass, x86-64** (x86_64/isel/peephole.xl, from `-O1`): it reads the bytes of one function
  back (decode.xl), changes instructions inside a block and writes the function again, before its
  branches are resolved. Copies and addresses move into the instructions that read them, a value is
  computed where it is copied to, a call's operand staged in a frame slot stays in a register, a load
  goes into the operation after it and a constant into the store, `mov r, 0` becomes `xor`, a compare
  with 0 becomes `test` or goes after a `sub` of the same register, and a near branch takes the short
  form. `> 0` unsigned is tested as `!= 0`: `test; ja` cost 22% in a short loop under Rosetta.
  - The register of a local is never dropped or renamed. The bytes of `__builtin_asm` and forms the
    pass does not look into read everything; a function with bytes `decode` cannot read stays as it is.
  - The selector tells it which registers a call reads (`Gen.calls`), which stores hold a word one load
    reads (`Gen.staged`) and where the `asm` bytes are (`Gen.opaque`).
  - A frame of 0 bytes has no `sub rsp`.
  - The new code of a function may be longer than the old: an address with a long displacement goes into
    each of its uses.
  - test/unit/x86_decode.test.xl, test/unit/condition_chains.test.xl, test/unit/far_fields.test.xl,
    test/e2e/machine_code.xl.
- **Conventions:** x86-64 xlang convention: scalars in rdi, rsi, rdx, rcx, r8, r9 then the stack,
  aggregates by pointer, sret in rdi. The C convention (`export(c)`, `declare`) is SysV on Linux and
  macOS (eightbyte classes). Win64 C (x86_64 windows): the four positions rcx, rdx, r8, r9 (or
  xmm0-3 for a float) by argument position, 32 bytes of shadow space, a composite of 1, 2, 4 or 8
  bytes as its bits in one register or stack word, any other composite as a pointer to a copy;
  the sret pointer takes rcx and comes back in rax; rdi and rsi are saved by the C functions and
  by the DLL entry, xmm6-15 by every function whose float locals use them. i686: stack arguments, cdecl; ebx, esi
  and edi are saved wherever the selector writes them. esp is reset from ebp after every C call,
  so a stdcall callee that was declared without its convention is harmless (test/e2e/win_api.xl); the DLL
  entry is itself stdcall (`ret 12`).
- **Conventions of Windows on i686** (i686/isel/conv.xl, i686/names.xl, test/e2e/win_conventions.xl):
  - `stdcall`: stack arguments, the callee pops them (`ret N`). `fastcall`: the first two arguments that are
    integers or pointers of at most 32 bits in ecx and edx, the rest as stdcall. `thiscall`: the first such
    argument in ecx, the rest as stdcall. A composite is never in a register.
  - The address of a result that is returned in memory is the first stack argument, popped with the others.
  - The symbol in the object is `_f@N` for stdcall and `@f@N` for fastcall, N the bytes of all arguments, those
    in registers included; thiscall adds nothing to the `_`. The linker imports `f` for both, and a DLL exports `f`.
- **try:** the stdlib unwinder (std/runtime/unwind.xl) reads a snapshot of 0 = catch address,
  1 = sp, 2 = fp, 3..7 = rbx, r12..r15 (x86-64), on Windows x86-64 also 29 = the top of the shadow stack,
  which the landing in front of the catch block pops back to (x86_64/isel/shadow.xl; the unwinder does not read it); 0 catch, 1 sp, 2 ebp, 3 ebx, 4 esi, 5 edi
  (i686). A landing pad is entered with rsp = callee fp + 16 and rbp = the frame's fp, so the
  pad addresses the frame through rbp only. The i686 selector writes that snapshot in 4-byte
  words, calls unwind(1) on entry, and gives every function a pad: `lea esp, [ebp - F]`, the
  defers, unwind(2), ud2. The pad table holds one (function, pad) pair per function.
  test/e2e/try_panic.xl uses no stdlib and carries its own i686 unwinder.
- **Relocations** (obj/index.xl): R_X86_PC32 (4-byte pc-relative field, value S + A - (P + 4),
  A the 4 bytes in place), R_X86_CALL32 (call/jmp rel32 to a function), R_X86_GOTPC32 (x86-64
  `mov r64, [rip + GOT]`: x86_64/isel gen.xl `gotAddr`, the address of a declared function
  without a body or a declared global of another module; test/e2e/got_lib.xl), R_ABS32 (4-byte absolute address), R_ABS64 (8-byte pointer).
  - ELF64 RELA: R_X86_64_PC32 2 (addend A - 4), PLT32 4 for calls, REX_GOTPCRELX 42 for GOT
    loads, 64 1, 32 10. Verified: test/e2e objects link with ld.lld and the call reaches its
    target.
  - ELF32 REL: R_386_PC32 2 (the in-place word is A - 4), R_386_PLT32 4 for calls, R_386_32 1.
  - Mach-O x86_64: X86_64_RELOC_UNSIGNED 0 (64 and 32 bit), SIGNED 1 (rip-relative data),
    BRANCH 2 (call), GOT_LOAD 3; the addend stays in place.
  - COFF AMD64: ADDR64 1, ADDR32 2, ADDR32NB 3, REL32 4 (GOT loads use `__imp_<sym>`). COFF I386:
    DIR32 6, DIR32NB 7, REL32 0x14; every symbol of an i386 object has the cdecl `_` prefix
    (`__imp__<sym>` for an import slot).
- **Objects:** ELF64 EM_X86_64 62 and ELF32 EM_386 3 (no `$a`/`$d` symbols, no attributes, no
  e_flags); Mach-O CPU_TYPE_X86_64 with subtype 3; COFF machine 0x8664 and 0x14c. Writers:
  elf/, macho/ (writeMacho(o, x64)), coff/ (writeCoff(o, machine)).
- **Entry and boot (Linux, generic OS):** the object defines `_start` (weak, the kernel's entry),
  `main` (C convention), `_xl_initAll`, `_xl_finiAll` (the hook table walkers, "Entry and
  boot"), `xl$entry`. i686 `_start` reads argc and
  argv from the stack and exits with `exit_group` (int 0x80 exit_group is 252).
- **Entry and boot (Windows):** x86-64 defines `mainCRTStartup` and `_DllMainCRTStartup`, as
  arm64 does. On i686 the COFF writer adds the `_` of every symbol, so the object holds `_mainCRTStartup` and, as
  cl.exe names it, `__DllMainCRTStartup@12`. ExitProcess is called as `_ExitProcess@4`, the name in the
  kernel32.lib of the SDK. `_xl_initAll` and
  `_xl_finiAll` walk the hook table as on arm64 ("Windows arm64", Hook table), with 4-byte words
  on i686. Under `--crt` both define the C `main` instead of `mainCRTStartup` ("Windows arm64",
  `--crt`).
- **Win64 boot (x86-64):** `mainCRTStartup` runs `_xl_initAll`; when the program has a
  `register(args)` role, it calls that role with the address of argc (`[rbp - 16]`), which writes
  argc there and returns argv; then it calls the entry with argc and argv, `_xl_finiAll`, and
  `ExitProcess` with the entry's result. `_DllMainCRTStartup`: reason 1 (attach) runs
  `_xl_initAll`, reason 0 (detach) runs `_xl_finiAll`; it returns TRUE, and saves rdi and rsi
  around the hooks (callee-saved under Win64; the e2e suite 3d checks it). A frame is probed by
  `xl$chkstk` (rax = frame size; it touches each page from the top) before rsp moves, so the
  guard page grows the stack in order; from `-O1` one below 2048 bytes is not, as it cannot pass the
  guard page.
- **syscall on Windows (x86-64):** the NT stub sequence, `mov r10, rcx; mov eax, N; syscall`.
  N is a constant from 0 to 0xffff: a tree of literals or one that names a `const`, which the
  lowering folds into one literal (src/lower/call.xl `lowerSyscall`; a `const` is otherwise read
  from memory). Arguments 1 to 4 go to rcx, rdx, r8, r9; arguments 5 to 8
  go to [rsp + 0x28] and up, stored in an area reserved around the instruction. Linux and macOS
  use the kernel's register sequence (macOS adds the BSD class and negates an errno).
- **Linking:** the own linkers on every OS (see "Linking"). The i386 PE entry is
  `_mainCRTStartup` (the object spells C names with `_`); a DLL's is `__DllMainCRTStartup@12`.
- **Status:** every test/e2e program passes on Linux x86-64 and i686 (docker linux/amd64,
  linux/386), on macOS x86-64 (Rosetta) and, run under Wine (CrossOver), on Windows x86-64 and
  i686, c_abi included; the shared libraries run their hooks on all of them. Open: i686 Windows
  `syscall` is E0714 by decision: Windows has no stable system call numbers, so a program calls an
  imported kernel32 or ntdll function instead. On Windows both stubs take argc and argv from the
  `register(args)` role (test/e2e/entry_args.xl registers a fixed one). On the Windows CI
  runners test/e2e/std_args.xl takes a real command line through the stdlib's role, and
  test/e2e/win_syscall_args.xl checks `syscall` arguments 5 to 8 against the NT kernel on x64
  and arm64.

## Language facts met while writing codegen

- A line may not start with a binary operator (`||`, `+`): a newline ends the expression unless
  a bracket is open. Put the operator at the end of the line.
- `type` and `str` are keywords and cannot name fields or variables.
- `String` has no indexed store; build bytes in a `Vec<u8>` or in order.

## Builtins for one instruction

- `__builtin_mulHigh`, `popCount`, `leadingZeros`, `trailingZeros`, `byteSwap`, `rotateLeft` and `rotateRight` are lowered
  by src/lower/cpu.xl to the word forms that mir/opt/idioms.xl and the rotation matchers know, so every target
  and level computes them, and from `-O1` they are the instruction the CPU has. `mulHigh` of 64 bits is the MIR
  operator `*^` on a 64-bit CPU (`umulh`, `mul`) and four products of halves elsewhere. A count of zeros of 0 is the
  width, and a rotation counts modulo the width.
- `__builtin_sqrt` is the MIR operator `sqrt `: `fsqrt`, `sqrtsd`, `vsqrt`. The interpreter and const-prop compute the
  same bits with src/util/float/sqrt.xl.
- test/unit/cpu_builtins.test.xl, test/unit/diag/cpu_builtins.xl, test/unit/diag/verify_cpu.xl (the proofs).

## Layout attributes, initializers and arm64 `asm`

- Layout attributes: `@repr(c)`, `@packed`, `@align(N)` and `@layout(shuffle)` reach the codegen
  through the flat HIR (XlcHirAggregate reprC, packed, minAlign, shuffled, seed) and
  common/layout.xl lays them out as the sema does (the shuffle is util/shuffle.xl, shared by
  both); a C header gets `__attribute__((packed))`/`((aligned(N)))`. test/e2e/layout_attrs.xl,
  header_layout.xl.
- Global initializers: lower/fold.xl folds arithmetic, casts and unary operators on literals
  into one literal, which the code generators can write.
- A Mach-O object's segment file image mirrors its memory image (filesize == vmsize): nm rejects
  an object where the file padding differs.
- arm64 `asm` (arm64/isel/asm.xl): a named operand is `xN` or `wN` (the register xN, the value
  extended by its type); any other name is an E0714 error. `{k}` expands to `wN` for an operand
  named `wN`, else to `xN`; `{k:w}` and `{k:x}` pick the width. The arithmetic, carry, vector, float,
  SHA, AES and polynomial multiply forms are tables (table.xl, wide.xl, vector.xl, fpu.xl, crypto.xl,
  access.xl over the parsed operands of operand.xl): each form is a function that gives the word, 0 when
  the operands have no encoding (test/unit/arm64_asm_*.test.xl). The assembler has the 32-bit
  (w register) form of every instruction with general registers (mov, ldr/str, ldp/stp, add,
  sub, and, orr, eor, cmp, cbz, cbnz; encoders in arm64/encode, checked by
  test/native/encode.xl); one instruction takes x or w registers, not a mix, and an address is
  always an x register or sp. A clobbered x register takes no `reg` operand; clobbered x19-x28
  and d8-d15 are saved around the template; sp, x18 and x29 cannot be operands or clobbers.
  test/e2e/asm_clobbers.xl.
