# Harness

The harness builds xlc, drives its tests and measures it. It serves CI, agents and people. It is
TypeScript on Bun, in tools/harness, as the quick checks on top of it are (docs/quick.md); all
other code of this repository is xlang. It holds no compiler logic. The `xl` tool is not used.
tools/examples, a file of its own, runs the programs of examples/ (docs/examples.md).

Run it from anywhere in the tree; `help` lists the commands, `help COMMAND` gives the options and
examples of one:

```
bun install                                  # once: the npm packages of package.json
bun tools/harness/main.ts <command> [arguments]
bun tools/harness/main.ts help unit
```

## Layout

The root package.json, bun.lock and tsconfig.json serve every TypeScript tool of the tree; the
packages go to the root node_modules (ignored by git). `bun run typecheck` checks the types.

- tools/harness/main.ts: the entry.
- src/cli: the command line on commander: the root command and its global options, the way a
  command is declared (define.ts), the shared help text.
- src/commands: one folder per command. `index.ts` declares the command (name, options, help,
  examples); `action.ts` does its work. A command of subcommands (`bench`) has a folder per
  subcommand.
- src/testing: the test suites, one folder each (mir, diag, programs, native, e2e, fuzz), and
  their runner.
- src/toolchain: the released xlc and the stdlib of toolchain.json, and the std unit.
- src/lib: what the rest is made of. fs (files, directories, globs, temp directories, hashes),
  process (Bun.spawn, every process measured), cmd (the command lines of xlc, git, tar, bash,
  rustc), output (stdout, notes, the clock of every line, colors, tables, numbers), metrics
  (usage, the cost of one test case and of its steps, statistics, the `--time` report), progress
  (the start and end lines of the steps of a long command, with their cost, and checks that run
  at the same time), pool (parallel work, locks), paths, host, errors.

The harness runs processes with Bun.spawn, reads and writes files with Bun.file and Bun.write,
and finds them with Bun.Glob. Other work is done by npm packages: commander, pathe, picocolors,
p-map, p-retry, pretty-ms, pretty-bytes, simple-statistics, cli-table3. Paths use forward
slashes, which Windows also reads.

In CI, .github/actions/setup installs Bun with its install script
(`curl -fsSL https://bun.sh/install | bash`, retried), runs `bun install --frozen-lockfile`
and fetches the toolchain; Bun, the npm packages and the toolchain come from the Actions cache
when they are there, and are saved to it right after a fetch. xlc needs no system linker; the
Linux tests job installs ld.lld for the e2e rows that link a C host program with it.

## Toolchain

tools/harness/toolchain.json pins the released xlc (a version of
github.com/hasirciogluhq/xlc) and the stdlib (a tag and commit of
github.com/hasirciogluhq/xl-std). On first use the harness fetches both at once into
build/harness/:
- build/harness/xlc/VERSION/xlc: the release archive of the host, checked against the release's
  checksums.txt;
- build/harness/xlc/latest.json: with `latest`, the newest published release found last, and
  when;
- build/harness/std/TAG/src: a shallow clone of the tag, checked against the pinned commit;
- build/harness/units: the stdlib as a unit (docs/units.md), one per compiler binary and
  configuration; the newest 8 and those used in the last hour stay;
- build/harness/tmp: scratch directories, on the device of the cache so their files move into
  it with a rename.

A program gets the stdlib with `-M std=DIR --import std -DfeatureDefaultAllocator=true`
(`flags` prints them). Environment overrides: HARNESS_XLC (a released xlc already on disk),
HARNESS_STD (a stdlib import root), HARNESS_STD_REPOSITORY (another clone source of xl-std).

The xlc pin follows the releases on its own. After the release job of ci.yml publishes a release,
its `pin` job runs `harness pin-xlc VERSION` on main and pushes the change as "chore(toolchain): xlc
vVERSION" (a push with the run's token starts no run of its own). `pin-xlc` changes the pin only
to a newer version: releases are ordered as semver orders them, so v1.1.0-rc.3 is newer than
v1.0.0, and v1.0.0 is newer than v1.0.0-rc.3. Every commit thus names the compiler it was
tested with, and the newest release builds the tree from the commit after its release on.

The version may also be `latest`: the newest published release, release candidates included,
found when the harness runs. The harness reads the `v*` tags of the xlc repository with
`git ls-remote` and passes over a tag whose release has no checksums.txt (v1.0.0-rc.23; a
later release makes its tag last). The answer is kept for 10 minutes in latest.json; when the
tags cannot be read, the last answer is used. `pin-xlc` leaves a pin of `latest` as it is.
`xlc-version` prints the version without a download.

Each field of toolchain.json is replaced by its environment variable when that is set and not
empty: HARNESS_XLC_VERSION (a version, or `latest`), HARNESS_XLC_REPOSITORY (the repository
whose tags name the releases), HARNESS_XLC_RELEASES (the base URL of the release downloads),
HARNESS_STD_REPOSITORY, HARNESS_STD_TAG and HARNESS_STD_COMMIT. A tag given without its commit
is refused: the commit check stays. `env` prints the toolchain in use and the variables that
replaced a field.

When a new release breaks the build, put an older version in toolchain.json, or move CI alone
off it without a commit: CI reads the repository variables HARNESS_XLC_VERSION, HARNESS_STD_TAG
and HARNESS_STD_COMMIT and passes them to every job.

    gh variable set HARNESS_XLC_VERSION --body 1.0.0-rc.13
    gh variable delete HARNESS_XLC_VERSION

To move to a new stdlib, change its tag and commit in toolchain.json. With the variables unset,
CI uses toolchain.json. The setup step of each job finds the version once, prints it as "xlc
release: VERSION", keys the toolchain cache with it and gives it to the later steps of the job.

## Commands

- `setup`: fetch the toolchain; `env`, `xlc`, `xlc-version`, `std`, `flags` print it (`xlc`,
  `xlc-version`, `std` and `flags` print bare values, without the clock, for `$(h std)`).
- `pin-xlc VERSION`: pin the released xlc of toolchain.json to VERSION when it is newer; the
  release job runs it.
- `build [-o FILE] [--xlc XLC] [xlc flags]`: build src/main.xl with the stdlib at `-O3` (a `-O`
  in the xlc flags overrides it). Default: build/xlc with the released xlc. A start line, and an end line with the wall time, CPU time and peak
  memory of the build.
- `run [--xlc XLC] [-f FLAG]... [--no-cache] [--raw] FILE [args]`: build FILE with the stdlib and run it with the
  args. The compiler is `--xlc`, else XLC, else the released xlc; the program finds its path in XLC. The
  program is kept in build/harness/run and not built again while the compiler, the stdlib, the flags and all
  .xl files below the folder of FILE are the same. A program is built each time when it has warnings, when a
  file there imports a path with `..`, when a flag is no `-O`, `-g`, `-D`, `-U` or `--test`, or when the folder
  has more than 2000 entries. The newest 16 programs and those used in the last hour stay. `--raw` gives the
  program the stdin, stdout and stderr of the harness, without the clock.
- `unit [XLC] [-j N] [--source] [--suite S]... [--slowest [N]] [patterns]`: the unit tests
  (below). XLC defaults to $XLC, else build/xlc. A pattern keeps the files whose path holds it.
  `--target wasm32-wasip1` runs the programs of test/unit as WebAssembly in Node (docs/wasm.md).
- `e2e [XLC] [-j N] [--slowest [N]] [patterns]`: the e2e tests (below). XLC defaults to $XLC,
  else build/xlc. A pattern keeps the cases whose name holds it.
- `vm [--here] [XLC] [patterns]`: the Windows drivers of test/e2e/driver at `-O0`, at `-O3` and with `--guard=cf`,
  signed and loaded in the virtual machine that `zwin` drives, their kernel log compared. No other command runs it. It
  needs osslsigncode, openssl, clang-cl and a machine that runs with test signing on, and starts none; a faulty driver
  stops that Windows. With `--here` the Windows the command runs on loads them, x86-64 or arm64, and PowerShell signs
  them: the runners of GitHub have test signing on, and CI does it there. Its files (C:/xlcdrv) and services (`xlcdrv_NAME`) are removed after each driver.
- `test [XLC]`: `unit`, then `e2e`.
- `exports read OUT`: what each system DLL of this Windows exports, one line per name. `exports write IN...` puts such
  files of an x64 and an arm64 system together into src/link/dlls, the own import tables of xlc.
- `listing`: the bytes of the instructions in src/link/crt, made again with llvm-mc after an instruction was changed.
  `bun test tools` fails when a byte is not that of its instruction; without llvm-mc it does not look.
- `fuzz [XLC] [-s SEED] [-n COUNT] [-j N] [--ways LIST] [--reduce] [--print]`: random programs
  whose output is known (below). XLC defaults to $XLC, else build/xlc.
- `native [-j N] [--xlc XLC]`: the encoders against the system assembler (macOS). Each case
  assembles test/native/NAME.s with clang and compares the listed bytes, halfwords or words with
  what NAME.xl prints, built with the stdlib by `--xlc`, else XLC, else the released xlc. The arm64
  case runs on Apple silicon only; off macOS nothing runs. One result line per case, as `unit`.
- `selfhost [options] [XLC]`: the self-host check of XLC (default: XLC, else build/xlc), below.
- `cross [-k DIR] [XLC] [TARGET...]`: the self-host chain for the other targets, on a Mac, below.
- `bench self`, `bench programs`, `bench compare`: measurements (below).

Global options, before or after the command: `--time` reports, after the command, the wall
time, the CPU time (user and system), the parallelism and the peak memory of all processes it
ran, and the slowest of them. `--verbose` prints every command line. `--no-color` (or NO_COLOR)
turns colors off; they are off when stdout is no terminal.

## Output

Every line the harness prints, on stdout and stderr, starts with the clock:
`[HH:MM:SS.mmm +M:SS.mmm]`, the local wall clock and the time since the command started
(`+H:MM:SS.mmm` past an hour). The output of a process the harness passes through (`build`,
`run`, the scripts) gets it line by line. A line that already starts with a clock keeps its
own, and a harness started by another one counts from the start of the first (HARNESS_T0, set
by the harness, carries it). The values of `xlc`, `std` and `flags` have no clock.

## Test results

Every test command (`unit`, `native`, `e2e`) runs its cases N at a time (default: one per CPU)
and prints, as it happens:

```
..   [unit/shifts] started
..   [unit/shifts] build started
..   [unit/shifts] build ended | 1.02s cpu 290 ms peak 65.2 MiB
..   [unit/shifts] run started
..   [unit/shifts] run ended | 12 ms cpu 4 ms peak 1.4 MiB
ok   [unit/shifts] | build 1.02s cpu 290 ms peak 65.2 MiB; run 12 ms cpu 4 ms peak 1.4 MiB | wall 1.03s, cpu 294 ms, peak 65.2 MiB
```

A case prints a line when it starts; each of its steps (build, link, run, inspect, compare, ...)
prints a line when it starts and one when it ends, with its wall time, the CPU time (user and
system) of its processes and the largest peak memory of one of them; the result line comes when
the case ends: `ok`, `FAIL` (the output follows below it) or `skip` (with the reason). After
the first `|` of a result line comes its cost: its steps, when it has two or more (steps of one
name add up), then the total of the case. Cases that run at the same time keep their numbers
apart; the clock of each line gives the time between any two. A skip that ran nothing shows no
cost.

Each command ends with a summary line with the counts and the cost of all its processes,
preparation included (CPU time added up, the largest peak of one process):

```
unit: 233 passed, 0 failed (14 mir, 129 diag, 90 programs, 8 at a time) | wall 1m 54.1s, cpu 9m 3.2s, peak 358 MiB
```

`--slowest [N]` lists the N slowest cases after the run (default 10).

## Unit tests

`unit` runs five suites and prints the lines of each case as above, as `unit/NAME`. `--suite`
picks suites. The suite `source` is one case: the `@test` functions in src, built from src/main.xl
with `--test` (docs/tests.md) and run. The suite `proofs` is one case too: `xlc src/main.xl --verify`
proves the `@proof` functions in src and the functions with an `ensures` (docs/verification.md). The
others are programs in test/unit:

1. test/unit/mir: programs whose MIR after a pass is checked. Each is run as
   `xlc FILE --dump-mir=PASS --verify-mir [flags]` (no stdlib); a non-zero exit fails it. Its
   comments say what to check:

   ```
   // pass: NAME          the pass whose MIR is printed (default: opt); `positions` prints the
   //                     source positions of the machine code and its inlined calls instead
   // flags: F1 F2        more flags of the compiler
   // check: T            T is on a line after the previous match
   // check-next: T       T is on the line right after the previous match
   // check-not: T        T is on no line between the matches around it (or to the end)
   ```

2. test/unit/diag (and its subdirectories): programs the compiler must refuse or warn about,
   every `.xl` file except `*_helper.xl` (a module other programs import). Each is run as
   `xlc FILE --check` (no stdlib, no code generation) and says what it expects in comments:

   ```
   N = 6    // expect: error[E0716]         a diagnostic of this code on this line
   N = 6    // expect: error[E0716]@5       ... at column 5 of this line
   // expect-file: warning[W0301]           one of this code on any line, or on none
   // expect-message: text                  the output holds this text
   // flags: --verify                       more flags of the compiler
   ```

   Several codes may follow one `expect:`. The run must report every expected diagnostic and no
   other error or warning, and exit 1 when an error is expected, else 0. It fails when it has not
   ended after 60 seconds. One code reported twice
   at the same line and column fails the program. A diagnostic reported in another file is
   matched by `expect-file` only.

3. test/unit/**/*.test.xl: programs on std/testing, built with the stdlib and
   `-DxlTestNoColor`, then run from the repository root; a program passes when it exits 0. Its
   steps are build and run. They are built at `-O0`; `// flags: -O3` gives a program more flags, and
   then std is compiled from its source.

The test programs read the stdlib from its unit: the harness writes it once with
`xlc --emit=unit std` and passes `--unit std=FILE`, so std is not compiled again for every
program. `--source` compiles std from its source instead. When the compiler's `--help` lists
`--verify-mir`, the test programs and the std unit are built with it; an older compiler, such as
the released one, is run without it.

## E2e tests

`e2e` checks the compiler binary on the host it runs on: everything that depends on the OS, the
CPU or a real toolchain. The programs are test/e2e/*.xl (and their C and C++ peers); the checks
are tools/harness/src/testing/e2e, one file per part in cases/. Each check prints one
`ok   [e2e/NAME]`, `FAIL [e2e/NAME] WHY` or `skip [e2e/NAME] WHY` line. Its steps are named
build (xlc), peer (a C or C++ compiler), link (ld.lld, cc), inspect (llvm-readobj, llvm-objdump,
otool, nm, readelf, dumpbin), run (the program, natively or in Docker), compare and probe.

1. The binary: `--version` reports XLC_VERSION of src/session/session.xl, and the binary links
   only against the OS (cases/binary.ts).
2. Native programs with no stdlib, built, started, their exit code and output checked
   (programs.ts); a lowering error writes no executable; an uncalled library function is not
   lowered in an executable but is under `--check`; `--log` writes a JSON record with the
   stages; compile-time evaluation on a 1 MB stack;
   units and `--previous` (units.ts); `--incremental` (incremental.ts), also with packages and a
   shared cache root (ready.ts); the same bytes with the stdlib and the program in two directories
   (paths.ts); `--serve` driven over its stdin and stdout (serve.ts); argv and the compiler's
   worker threads with the stdlib;
   the C convention with a C peer and the C header (host.ts); on macOS x86-64 under Rosetta,
   libSystem, dylibs and C++ under `--crt` (macos.ts); on Linux `--crt`.
   With `-g`, lldb on macOS and gdb on Linux find the lines of a program (debug.ts).
3. An object file of every target, read back by llvm-readobj (and nm on macOS); the PE programs,
   DLLs and the static MSVC runtime of Windows x64, i686 and arm64, linked and read back on every
   host and run on Windows, where an output another process still holds is replaced once it is
   let go (windows.ts); Windows drivers, read back only (drivers.ts); shared libraries (shared.ts, macos.ts); Linux programs
   and shared libraries of every CPU, run in Docker containers (linux-docker.ts); kernels for a
   target without an OS, run in QEMU's system emulators (bare.ts).
4. `-o -` writes to stdout; `--dump-layout` prints the layouts (objects.ts).

A check that needs a tool the host lacks (clang, clang-cl, lld-link, llvm-dlltool,
llvm-readobj, llvm-objdump, ld.lld, docker) is skipped with a line that names it, or, for a
Docker platform the host cannot run, left out after one `skip [e2e/docker]` line. A program of
another OS or CPU that the host cannot run is linked and read back, and its line says
`(linked; run skipped: needs ...)`. Checks that must run in order, such as the builds of one
incremental cache, are one case. The checks write into a directory of build/harness/tmp,
removed after the run. The stdlib of std_args.xl is the one of the toolchain.

## Random programs

`fuzz` looks for programs that compile and then do the wrong thing. A seed makes one program
(testing/fuzz/gen.ts) of functions, closures, loops, `switch`, `try`, `?`, structs, classes,
payload enums, arrays and `Vec`, around a class whose every object is numbered and prints when it
is made, moved, read and dropped. An interpreter of the program tree (interp.ts) computes the
output, so a fault that is the same at every `-O` level is found too. The judge (judge.ts) builds
the program in each of the `--ways`, runs it and compares: a different output, a refused program, a
crash and a hang are failures. `--reduce` cuts the program down while it fails the same way
(reduce.ts); `--print` prints it.

- A failure is a fault of the compiler or of the interpreter. Check the reduced program against
  docs/ before reporting it.
- `KNOWN_REFUSALS` in judge.ts lists the messages of valid programs the compiler refuses: such a program is skipped. The
  change that fixes the bug SHOULD remove its entry. A bug the generator has to avoid gets such a list in gen.ts.
- Drops that follow each other are compared as a set, unless `--strict` is given.
- A change of gen.ts changes the program of every seed.
- CI runs seeds 1 to 150 at -O0 with stage 3 of the linux-amd64 and windows-amd64 hosts. Other
  seeds and ways are run by hand: `fuzz -s 5000 -n 2000 --ways O0,O2,inc build/xlc`.

## Measurements

- `bench self [-n RUNS] [-w WARMUP] [--xlc XLC]... [--file FILE] [--budget MS] [--json FILE]`:
  each compiler (`released` names the released xlc; default build/xlc) builds FILE (default
  src/main.xl) with the stdlib at `-O3` (xlc flags after `--` override it), WARMUP times
  unmeasured, then RUNS times. The table gives the
  median wall time and its deviation, the fastest run, the CPU time, the peak memory, the output
  size and the time against the first compiler. With `--budget` the command fails when a median
  is over it.
- `bench programs [-n RUNS] [-w WARMUP] [--build-runs B] [--xlc XLC] [--no-rust] [--no-go]
  [--json FILE] [patterns]`: every bench/GROUP/NAME/NAME.xl (docs/bench.md) but those of
  bench/cmp is built B times (default 3) with the stdlib by the compiler under test at `-O2`, its twin
  NAME.rs by `rustc -O` when rustc is on PATH and NAME.go by `go build` when go is. Every binary
  runs WARMUP times unmeasured, then RUNS times, in a temp directory. The first table gives the
  build times, the binary size, the median run times and their ratios; the second the median
  time of each case the programs measured themselves. The twins must print the same text and
  checksums as xlc; the command fails when they differ. A pattern keeps the programs whose
  GROUP/NAME holds it.
- `bench compare [-n RUNS] [-w WARMUP] [--build-runs B] [--py-runs P] [--langs LIST] [--mode MODE]
  [--xlc XLC] [--json FILE] [--markdown FILE] [--record NAME [--note TEXT]] [--allow-noise]
  [patterns]`: every bench/cmp/NAME/NAME.xl is built B times in the build mode MODE (release, o2,
  debug) with its twins in Rust, Go, C, C++ and Python, and once more by xlc with `--time-passes`.
  `--langs` names the languages (xl,rs,go,c,cpp,py). Each case then runs alone in a temp directory,
  one process at a time, the languages taking turns: WARMUP times unmeasured and RUNS times, Python
  P times. `--base XLC` measures a second xlc in the same turns, with `--base-json`,
  `--base-markdown` and `--base-record` for its results. `--history DIR` keeps the records in DIR,
  not in bench/history. An unsteady run is not recorded (docs/bench.md). After a summary, the
  tables, none wider than 7 columns, give the
  compiler's wall time, CPU time and peak memory; the binary, stripped, its code and its data; the
  xlc stages; the time each case measured itself and its ratios; the CPU time, memory, page faults
  and context switches each case measured itself; and the wall time, CPU time and peak memory of
  each case's process (docs/bench.md). `--markdown FILE` also writes the tables as Markdown.
  `--record NAME` keeps the results and what made them in bench/history/NAME, with the note of
  `--note`. The languages must print the same checksums; the command fails when they differ.

`--json FILE` also writes the numbers of a measurement as JSON; for `bench programs` and `bench
compare` every statistic and every sample.

## Self-host

`selfhost [-o FILE] [--stage1] [--digests FILE] [-j N] [--only PARTS] [--stage3 FILE]
[--shard K/N] [XLC]`: the compiler under test, XLC, builds xlc from this tree at `-O3` (stage
2), and stage 2 builds it again (stage 3). Stage 2 already runs code this tree generated, so
stages 2 and 3 must be the same bytes (the fixpoint). A stage 4 would add nothing: it is stage 3
building the same source, and the compiler is deterministic. Stage 3 (built with one thread
per CPU) builds the tree again with `-j 1`, and the result must be stage 3's bytes: the
output does not depend on the thread count. Then the same at `-O0`: stage 3
builds the tree at `-O0`, that compiler builds it again, and the two must be the same bytes, so
the unoptimized compiler generates what the optimized one does.

The fixpoint proves the compiler consistent, not correct: a miscompile that reproduces itself
in the compiler it builds leaves stages 2 and 3 equal. `--stage1` says XLC is stage 1, built from
this tree by the released xlc, and adds the checks against it: the diff runs stage 1 and stage
3 on every test input, and two compilers of the same source made by different code generators
must exit, print and write the same bytes.

The parts (`--only`, separated by commas):
- chain: stages 2 and 3, the fixpoint, and stage 3 checks the tree for i686 Windows
  (`--check`): a 32-bit target, where `usize` is not `u64`. `-o FILE` copies stage 3 to FILE when
  every check passed; the release ships it.
- stage1: the unit and e2e tests of stage 1 (needs `--stage1`), run while the chain builds.
- stage3: the unit and e2e tests of stage 3 (`harness unit` as a child process, whose result
  lines are counted for the progress; the e2e suite in the harness itself).
- diff: stage 1 against stage 3 (needs `--stage1`). Each input runs by both in a directory of
  its own with the same relative output name; both must exit the same, print the same to stdout
  and to stderr, and write the same object. The compilers are started directly and the bytes
  compared in the harness. The inputs:
  - std: each compiler writes the std unit (docs/units.md) once; the units must agree section
    by section, apart from the two that name the compiler by design (the `compiler=` line of
    `meta`, and every `fp:PATH`);
  - unit: every test/unit/*.test.xl, `--emit obj` for the host, each compiler reading its own
    std unit: the object of the program itself must be the same;
  - e2e: every test/e2e/*.xl, no stdlib, `--emit obj` for each of the 13 targets xlc has a
    backend for;
  - diag: every test/unit/diag program, `--check`.
  A and B of one input run at the same time; the costliest inputs run first. `--shard K/N` runs
  the K-th of N parts: the inputs are sorted by weight, then name, and each goes to the part
  with the least weight so far, so the split is the same on every host and the slow inputs are
  spread evenly.
- digests: stage 3 compiles src/main.xl with the stdlib for each of the 8 targets the tree
  builds for, and `--digests FILE` gets one `<target> <sha256>` line per target. For Windows it also links the
  compiler as a program, and a DLL on the Universal CRT with its import library: `<target>/<file> <sha256>`. CI compares the
  files of every runner: the same tree must compile to the same bytes for a target whatever
  host, CPU and code generator lineage made the compiler (diverse double-compiling). It needs
  stage 3 only, no stage 1.

Default: chain and stage3; `--stage1` adds stage1 and diff, `--digests` adds digests, and
diff given with `--digests` runs digests too. Without chain, `--stage3 FILE` names the stage 3
to check and nothing is built. Refused, with exit 2: an unknown part; stage1 or diff without
`--stage1`; `--stage3` with chain; no `--stage3` without chain when a part needs stage 3; `-o`
without chain; digests without `--digests` or `--digests` without digests; `--shard` without
diff.

The checks after the chain run at the same time and share the `-j N` CPUs (default: one per
CPU): a check that runs one process at a time (i686) holds one, and the checks that run
many (unit, diff, digests) share the rest equally. The e2e tests run as many at once as the
share, but hold one CPU: their processes mostly wait. Every phase prints a start line
(`==> stage 2: stage 1 builds this tree`) and an end line with its result and its cost
(`<== ok   [selfhost/stage2] built | wall 10.9s, cpu 10.7s, peak 2.05 GiB`): each stage, the
fixpoint, each check, the copy. Each diff input and digest target
prints the lines of a test case (see "Test results"). The cost of a phase is its wall time, the
CPU time of its processes (and of the harness itself for a phase that runs in it, such as a
compare) and the largest peak memory of one of them. The output of a check is printed as it
comes; a check that failed prints its FAIL lines again below its end line. While checks run, a line about every 30 seconds names each one with its time and
how far it got (`stage 1 and stage 3 differ (1:30, 212/281)`). The last line gives the result
and the cost of the whole command.

CI (.github/workflows/_chain.yml) runs the parts on runners of their own, for example:

```
selfhost --only chain -o build/stage3/xlc build/xlc
selfhost --only stage3 --stage3 build/stage3/xlc build/xlc
selfhost --only digests --stage3 build/stage3/xlc --digests build/digests/OS-ARCH.txt
selfhost --stage1 --only diff --stage3 build/stage3/xlc build/xlc
```

`--shard K/N` splits the diff over N runners when one is too slow; CI does not need it today.

The byte comparisons need a linker that does not stamp the time into the image: xlc's own PE
linker writes a hash of the image as its stamp.

`cross [-k DIR] [XLC] [TARGET...]` runs the same chain on a Mac for the targets the Mac is not.
For each target XLC cross-builds xlc for the target (stage 1x); stage 1x builds stage 2 in the
target's environment, and stage 2 builds stage 3 there. Stages 2 and 3 must be the same bytes
(fixpoint), and so must stages 1x and 2 (host: the same source compiled and linked by xlc's own
linker for the same target). TARGET is one of:
- macos-x86_64: x86_64-apple-darwin under Rosetta (`arch -x86_64`), on an arm64 Mac;
- linux-x86_64, linux-arm64: x86_64- and aarch64-unknown-linux-gnu in Docker (`--platform
  linux/amd64` or `linux/arm64`), in the alpine:3.22 image (fetched on first use). The tree,
  the stdlib, the module roots and the work directory are mounted at their physical host paths,
  so every stage sees the same paths. The cost of a stage there is that of the docker client;
  the container is not measured;
- windows-x86_64: x86_64-pc-windows-msvc under Wine: `kr EXE ARGS` runs a 64-bit
  Windows program in the bottle, whose sandbox hides the Mac's folders: the sources and the stages
  are in a folder of its drive C: during the run.
The default is all four. A target whose environment is missing is skipped, not failed. `-k DIR`
keeps the stages and their logs in DIR; a target's old stages there are removed first. CI does
not run it.
