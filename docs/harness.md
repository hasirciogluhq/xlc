# Harness

The harness builds xlc, drives its tests and measures it. It serves CI, agents and people. It is
the only code of this repository not written in xlang: TypeScript on Bun, in tools/harness. It
holds no compiler logic. The `xl` tool is not used.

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
- src/testing: the test suites, one folder each (mir, diag, programs, native, e2e), and their
  runner.
- src/toolchain: the released xlc and the stdlib of toolchain.json, and the std unit.
- src/lib: what the rest is made of. fs (files, directories, globs, temp directories, hashes),
  process (Bun.spawn, every process measured), cmd (the command lines of xlc, git, tar, bash,
  rustc), output (stdout, notes, the clock of every line, colors, tables, numbers), metrics
  (usage, the cost of one test case and of its steps, statistics, the `--time` report), pool
  (parallel work, locks), paths, host, errors.

The harness runs processes with Bun.spawn, reads and writes files with Bun.file and Bun.write,
and finds them with Bun.Glob. Other work is done by npm packages: commander, pathe, picocolors,
p-map, p-retry, pretty-ms, pretty-bytes, simple-statistics, cli-table3. Paths use forward
slashes, which Windows also reads.

In CI, .github/actions/setup installs Bun with its install script
(`curl -fsSL https://bun.sh/install | bash`, retried), runs `bun install --frozen-lockfile`,
installs LLVM's lld on Linux and macOS, and fetches the toolchain.

## Toolchain

tools/harness/toolchain.json pins the released xlc (a version of
github.com/hasirciogluhq/xlc) and the stdlib (a tag and commit of
github.com/hasirciogluhq/xl-std). On first use the harness fetches both at once into
build/harness/:
- build/harness/xlc/VERSION/xlc: the release archive of the host, checked against the release's
  checksums.txt;
- build/harness/std/TAG/src: a shallow clone of the tag, checked against the pinned commit;
- build/harness/units: the stdlib as a unit (docs/units.md), one per compiler binary and
  configuration;
- build/harness/tmp: scratch directories, on the device of the cache so their files move into
  it with a rename.

A program gets the stdlib with `-M std=DIR --import std -DfeatureDefaultAllocator=true`
(`flags` prints them). Environment overrides: HARNESS_XLC (a released xlc already on disk),
HARNESS_STD (a stdlib import root), HARNESS_STD_REPOSITORY (another clone source of xl-std).
To move to a new xlc or stdlib, change toolchain.json.

## Commands

- `setup`: fetch the toolchain; `env`, `xlc`, `std`, `flags` print it (`xlc`, `std` and
  `flags` print bare values, without the clock, for `$(h std)`).
- `build [-o FILE] [--xlc XLC] [xlc flags]`: build src/main.xl with the stdlib. Default: build/xlc
  with the released xlc.
- `run [--xlc XLC] [-f FLAG]... FILE [args]`: build FILE with the stdlib and run it with the
  args. The compiler is `--xlc`, else XLC, else the released xlc.
- `unit [XLC] [-j N] [--source] [--suite S]... [--slowest [N]] [patterns]`: the unit tests
  (below). XLC defaults to $XLC, else build/xlc. A pattern keeps the files whose path holds it.
- `e2e [XLC] [-j N] [--slowest [N]] [patterns]`: the e2e tests (below). XLC defaults to $XLC,
  else build/xlc. A pattern keeps the cases whose name holds it.
- `test [XLC]`: `unit`, then `e2e`.
- `native [-j N] [--xlc XLC]`: the encoders against the system assembler (macOS). Each case
  assembles test/native/NAME.s with clang and compares the listed bytes, halfwords or words with
  what NAME.xl prints, built with the stdlib by `--xlc`, else XLC, else the released xlc. The arm64
  case runs on Apple silicon only; off macOS nothing runs. One result line per case, as `unit`.
- `selfhost [args]`: test/selfhost/run.sh; `cross [args]`: test/selfhost/cross.sh. The scripts
  take the stdlib flags and run the unit tests through the harness.
- `bench self`, `bench programs`: measurements (below).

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

`unit` runs three suites and prints the lines of each case as above, as `unit/NAME`. `--suite`
picks suites.

1. test/unit/mir: programs whose MIR after a pass is checked. Each is run as
   `xlc FILE --dump-mir=PASS --verify-mir [flags]` (no stdlib); a non-zero exit fails it. Its
   comments say what to check:

   ```
   // pass: NAME          the pass whose MIR is printed (default: opt)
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
   ```

   Several codes may follow one `expect:`. The run must report every expected diagnostic and no
   other error or warning, and exit 1 when an error is expected, else 0. One code reported twice
   at the same line and column fails the program. A diagnostic reported in another file is
   matched by `expect-file` only.

3. test/unit/**/*.test.xl: programs on std/testing, built with the stdlib and
   `-DxlTestNoColor`, then run from the repository root; a program passes when it exits 0. Its
   steps are build and run.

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
   (programs.ts); a lowering error writes no executable; compile-time evaluation on a 1 MB stack;
   units and `--previous` (units.ts); `--incremental` (incremental.ts); argv with the stdlib;
   the C convention with a C peer and the C header (host.ts); on macOS x86-64 under Rosetta,
   libSystem, dylibs and C++ under `--crt` (macos.ts); on Linux `--crt`.
3. An object file of every target, read back by llvm-readobj (and nm on macOS); the PE programs,
   DLLs and the static MSVC runtime of Windows x64, i686 and arm64, linked and read back on every
   host and run on Windows (windows.ts); shared libraries (shared.ts, macos.ts); Linux programs
   and shared libraries of every CPU, run in Docker containers (linux-docker.ts).
4. `-o -` writes to stdout; `--dump-layout` prints the layouts (objects.ts).

A check that needs a tool the host lacks (clang, clang-cl, lld-link, llvm-dlltool,
llvm-readobj, llvm-objdump, ld.lld, docker) is skipped with a line that names it, or, for a
Docker platform the host cannot run, left out after one `skip [e2e/docker]` line. A program of
another OS or CPU that the host cannot run is linked and read back, and its line says
`(linked; run skipped: needs ...)`. Checks that must run in order, such as the builds of one
incremental cache, are one case. The checks write into a directory of build/harness/tmp,
removed after the run. The stdlib of std_args.xl is the one of the toolchain.

## Measurements

- `bench self [-n RUNS] [-w WARMUP] [--xlc XLC]... [--file FILE] [--budget MS] [--json FILE]`:
  each compiler (`released` names the released xlc; default build/xlc) builds FILE (default
  src/main.xl) with the stdlib, WARMUP times unmeasured, then RUNS times. The table gives the
  median wall time and its deviation, the fastest run, the CPU time, the peak memory, the output
  size and the time against the first compiler. With `--budget` the command fails when a median
  is over it.
- `bench programs [-n RUNS] [-w WARMUP] [--xlc XLC] [--no-rust] [--json FILE] [patterns]`: every
  test/bench/NAME.xl is built with the stdlib by the compiler under test, and its twin NAME.rs by
  `rustc -O` when rustc is on PATH. Both binaries run WARMUP times unmeasured, then RUNS times.
  The table gives the build times, the median run times and their ratio. Both must print the
  same; the command fails when they differ.

`--json FILE` also writes the numbers of a measurement as JSON.
