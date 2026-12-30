# Examples

examples/ has programs that test the compiler the way a real program uses it: each one is whole, checks itself and exits
with 0 when all is right. An example says in its first lines what can go wrong and why. Some fail on purpose until an
issue is closed; they name the issue.

## Run

```
bun tools/examples/main.ts                          # all, with build/xlc and the stdlib of the harness
bun tools/examples/main.ts integers threads/bank    # those with this text in their name
bun tools/examples/main.ts --target arm --opt O3    # one target, one level
bun tools/examples/main.ts --packages DIR packages  # DIR has a checkout of each package: DIR/xl-crypto, ...
```

Each target and level is a new build. What this machine cannot run is `skipped`, with the reason. The programs that are
needed:

- arm, i686, the other 64-bit CPU: QEMU (`qemu-arm`, `qemu-aarch64`); cortex-m3 and cortex-m4: `qemu-system-arm`.
- win: `kr`, `wine64` or `wine`. wasm: `node`. c-abi: `clang`. The drivers are built and read with `llvm-readobj`.
- On a Mac `x64` and `a64` are programs of macOS. This was not tried yet.

A line starts with one of these:

- `ok`: it holds.
- `known`: it fails, and its `known` line names the issue.
- `FIXED`: it has a `known` line and does not fail any more. The line MUST be taken away.
- `FAILED`: a new fault. The run exits with 1, as for `FIXED`.

## Areas

| Directory | What it is about |
| --- | --- |
| integers | loops, ranges, casts, sizes; the optimizer against code it cannot look into |
| ownership | moves, drops, panics, addresses that leave a frame, slices |
| proof | `--verify`: what must be proved, and false claims that must not be |
| threads | atomics, locks, thread start and end, `Once` |
| c-abi | arguments, results and struct layouts between xlang and C built by clang |
| targets | Cortex-M with no OS, a Windows driver |
| wasm | panics and unwinding, also on every other target |
| tools | `--incremental`, `--serve` |
| packages | xl-crypto, xl-compress, xl-http, xl-fiber |

## The first lines

```
// area: integers
// cause: what goes wrong
// probable: where the fault is or would be
// targets: x64 arm            all: x64 a64 arm i686 win wasm
// expect: refused E0767       without this line: the program has to exit with 0
// known: i686 #84, arm #84    or `known: #82` for every target
```

`expect` is one of:

- `refused [CODE...]`: `--check` has to give an error, and only one of these codes.
- `marks`: exactly the diagnostics of the `// expect: error[CODE]` marks, each on its line. `quiet`: none.
- `proofs all`, `proofs none`: every `@proof fn` is proved, or none is. `proofs warned`: the run does not look good.
- `source`: the program prints a program, which has to build and exit with 0.
- `incremental`: after each `// change: FILE | OLD | NEW` a build with a cache prints what one without a cache prints.
- `server check`: after each `// edit: OLD | NEW` the server says what `--check` says. `server remarks N`: the server
  answers N requests.

Other lines: `c` names C files, `packages` the packages, `roots` module roots, `std: none` leaves the stdlib out.

A fault that needs a new example gets one here and an issue that points to its lines. A fault that is fixed also gets
its test in test/ (CLAUDE.md, "Tests"). A security fault of a package MUST NOT get an example before it is fixed.
