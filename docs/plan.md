# Plan

The one plan of this repository: what is left to build, in the order it is built. A finished item is
deleted from this file. No other document holds steps, tasks or progress.

- Each step lands with the tests that fail without it and keeps the self-host fixpoint
  (docs/harness.md).
- Generated code MUST be at most 1 percent slower than the fastest other language in every case of
  `bench_langs` (docs/quick.md).
- The stdlib is not changed for now: what steps 8 and 9 name in xl-std waits.
- Until the stable v1 release xlc keeps no backward compatibility.
- macOS and Windows x86-64 are built and tested locally in every step: macOS arm64, macOS x86-64 under
  Rosetta, Windows x86-64 with `kr`. Linux MAY be checked in the local container (CLAUDE.md, "Tests").
  Windows arm64 is written with them and runs only in CI. i686, arm32 and the full check of Linux
  follow in step 10. CI is the last check.

## Measurements

macOS arm64, 2026-12-23, the least of 10 runs beside other work.

| Build | Now | Target |
|---|---|---|
| hello world `-O0` | 0.08 s | 0.08 s |
| self-build `-O0` | 0.76 s | 1.0 s |
| self-build `-O3` | 1.27 s | 1.5 s |

- The self-build at `-O0` by phase: hir 171 ms, load 169, analysis 130, codegen 121, mir 55, opt 28,
  link 27, sema 25. At `-O3` opt takes 481 ms and codegen 157.
- The largest passes at `-O3`, summed over all threads: copy-prop 431 ms, licm 357, bce 327,
  simplify-cfg 289, gvn 258, sroa 251.
- Generated code at `-O3` against Rust, the cases over 2x: hashmap/lookup-miss 8.9x, vec/clone 8.8x,
  std-sort 6.9x, hashmap/lookup-hit 5.5x, hashmap/remove 5.5x, vec/pop-all 4.8x, vec/push-grow 4.0x,
  hashmap/iterate 3.5x, vec/string-build 3.4x, hashmap/string-keys 3.3x, hashmap/insert 3.0x,
  vec/struct-vec 2.0x. Target: none over 2x.

## Steps

### 8. Metaprogramming (docs/metaprogramming.md)

- xl-std: `std/meta` (the description parsed into records, a source builder) and `std/derive` (`eq`,
  `clone`, `debug`, `hash`, `default`).
- xl-std writes `macro assert(...)`; then `define name(...) { ... }` is an error and `define` means a
  constant only.
- The language docs of attribute functions, compile-time calls and macros (xlang repository), with the
  first release that has them.

### 9. Verification (docs/verification.md)

- Property-based testing: generators and shrinking in std/testing (xl-std), the clauses as the oracle.
- The language docs of `@proof`, `@unwind`, `__builtin_any`, `assume` and the wrapping builtins (xlang
  repository), with the first release that has them.
- `--verify`: a `declare fn` with clauses that takes a pointer (what it may write through it).
- Refinement types (`type Index = usize where it < N`), if at all.

### 10. The other systems and CPUs

- arm32 and i686: the linear scan of arm64 and x86-64 (src/codegen/common/regalloc.xl), and their tail
  calls as jumps (src/codegen/common/tail.xl).
- arm32 copies several words at once.
- Windows on arm64 and i686: what steps 1 to 9 changed still has to be run; what fails is fixed.
- Linux on x86-64, arm64, i686 and arm32: what steps 1 to 9 changed is checked and fixed.

### 11. CI

- One full CI run on every host; what fails is fixed until it is green.

### 12. The Windows MSVC targets

- Every "Missing" of docs/pc-windows-msvc/docs.md. The order: image and object parity, own import tables, security features, the PDB comparison, i686. Built beside steps 8 to 11.

### 13. Build cache and `--serve`

Built now with step 14, before steps 8 to 12. The slices of both steps are built in the order of their
numbers. Each works from end to end and lands with its tests and documents. What a slice names in `xl`
or xl-lsp is done in their repositories and needs a release of xlc.

- 13.1 Arguments of meta functions. A meta function is a function the compiler runs while it compiles:
  `@macro fn`, `@attribute fn` and later `@pass fn`. This slice covers the arguments of an attribute.
  - `key = value` goes to the parameter of that name, in any order. A value without a key goes to the
    parameter at its index.
  - A value without a key after one with a key is an error.
  - Every value must fit the type of its parameter. An unknown key, a parameter given twice and a missing
    one without a default are errors.
  - A parameter MAY have a default. A last `[]str` parameter takes the values and keys left over.
  - `@macro` and `@attribute` on a definition refuse arguments they do not know.
- 13.2 Paths in objects. An object holds source paths (backtrace table, contract messages, `-g`) and its
  key does not, so a cache used from two directories links the paths of the other one.
- 13.3 Ready stdlib and packages. A shared cache root and a project cache root, given by the caller, with
  documented defaults. Units work together with `--incremental`: only changed modules of the program are
  compiled at `-O0`. `--no-cache` turns the cache off. Old entries are deleted by age. `xl build` passes
  the roots and is incremental by default, `xl env --json` prints them, `xl clean` empties them.
- 13.4 `xlc --serve` with `check`: JSON lines on stdin and stdout, one process per project, open texts in
  memory only, progress events while the cache fills, an open file before the rest, a newer edit cancels
  older work. xl-lsp shows diagnostics and progress with it.
- 13.5 `symbol` and `complete` in `--serve`, also for the names and arguments of meta functions. xl-lsp
  uses them; then `--query` and `--overlay` are deleted.
- 13.6 Speed of `--serve`. Unchanged modules are not parsed again, in memory and on disk, under a key
  without the optimization level and `-g`. Memory does not grow over thousands of edits.
- 13.7 Incremental at `-O2` and `-O3`. The key of a module holds the bodies inlined into it, and code
  nothing reaches is left out at link time. The program is not slower or larger than without the cache.
- 13.8 `xl` keeps packages per user, not per project.

### 14. Plugins

xlc gives the support only: no pass is built in and xlc knows no pass by name. The plugin's author
chooses the names, the options and what the pass does, such as `flatten`, `virtualize`, `obfuscate` or
`encryptStrings`.

```
@pass(stage = beforeOptimization)
export fn virtualize(ctx: *PassContext, f: *MirFunction, level: i64 = 1) { ... }

@virtualize(level = 2)
fn check() -> bool { ... }
```

- A plugin comes in one of two ways, and the code that uses it is the same for both:
  - a package in source (or a unit), found through the import and run in the compile-time interpreter. It
    works on every host. This is the default;
  - a shared library, `--plugin NAME=PATH`. It is built for the system and CPU xlc runs on, not for the
    target, so its author ships one file per host. It names its passes and their parameters to xlc. One of
    another interface version is refused. Only the command line or the project's own manifest names it.
- `ctx` holds the target triple, system, CPU, pointer width, optimization level, debug flag and a seed,
  and reports errors and warnings. A pass reads the target from it, not from `#if`, which in a shared
  library is that of the host. There is no global configuration. A pass that does not support a target
  checks `ctx` and reports an error.

- A stage is `beforeOptimization`, `afterOptimization` (the default) or `link`.
- The types a pass gets come from xlc, not from a library. They are a documented, versioned interface.
- The name is found through the import. It gives no W0777, also in a build that does not run passes; a
  name nobody defines still gives it. Arguments follow 13.1.
- The attribute turns the pass on for one function. Passes run in the order the attributes are written.
  Several `@pass fn` of one name with different stages and the same options run from one attribute.
- A marked function is not inlined before its passes ran.
- A pass says what it reads: a function (the default), a module or the program. Its code, options and
  order go into the cache key. A pass that says it is not deterministic turns the cache off for the
  modules it touches.

Slices:

- 14.1 `@pass` on the MIR of one function, both optimization stages: definition, use, `ctx`, cache key, the
  MIR verifier after each pass, an option that turns passes off, a step limit that fits passes, and the
  names in `--serve`. The example is `flatten`, and its time is measured.
- 14.2 Passes that add functions and data to a module. The examples are `encryptStrings` and `virtualize`.
- 14.3 The `link` stage: symbols and sections of the program. The example hides names.
- 14.4 External tool: `xl build` runs a tool on the linked file (xlang repository; xlc runs no program).
  Only the project's own manifest can name a tool, never a dependency. On macOS the file is signed again.
- 14.5 `--plugin` with a shared library: macOS, then Windows. Linux last: the released xlc must be able to
  load one there. The hash of the file goes into the cache key.
- 14.6 The whole of steps 13 and 14 on Windows x64 with `kr`, on Linux in the container, then in CI.

E2e tests of 14.1 to 14.5: the changed program gives the same result as the plain one, also with
unwinding, `-O0` and `-O3`, a cold and a warm cache; an unmarked function is unchanged; a failing tool and
a pass that returns bad MIR stop the build with a clear error. The examples live in test/.

## On hold

Each starts only when the user says so.

- A debugger test on Windows arm64: it needs a released xlc for that host.
