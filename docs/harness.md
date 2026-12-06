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
- src/testing: the test suites, one folder each (mir, diag, programs, native), and their runner.
- src/toolchain: the released xlc and the stdlib of toolchain.json, and the std unit.
- src/lib: what the rest is made of. fs (files, directories, globs, temp directories, hashes),
  process (Bun.spawn, every process measured), cmd (the command lines of xlc, git, tar, bash,
  rustc), output (stdout, notes, colors, tables, numbers), metrics (usage, the cost of one test
  case, statistics, the `--time` report), pool (parallel work in order), paths, host, errors.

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

- `setup`: fetch the toolchain; `env`, `xlc`, `std`, `flags` print it.
- `build [-o FILE] [--xlc XLC] [xlc flags]`: build src/main.xl with the stdlib. Default: build/xlc
  with the released xlc.
- `run [--xlc XLC] [-f FLAG]... FILE [args]`: build FILE with the stdlib and run it with the
  args. The compiler is `--xlc`, else XLC, else the released xlc.
- `unit [XLC] [-j N] [--source] [--suite S]... [--slowest [N]] [patterns]`: the unit tests
  (below). XLC defaults to $XLC, else build/xlc. A pattern keeps the files whose path holds it.
- `e2e [XLC]`: test/e2e/run.sh, with XLANG_STD set to the stdlib.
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

## Unit tests

`unit` runs three suites, N programs at a time (default: one per CPU), and prints one
`ok   [unit/NAME]` or `FAIL [unit/NAME]` line per program, in file order. `--suite` picks
suites; `--slowest` lists the slowest programs after the run.

Each result line ends with the cost of its case: `| wall 410 ms, cpu 380 ms, peak 45.2 MiB`, the
wall time of the case, the CPU time (user and system) of the processes it ran, and the largest
peak memory of one of them. Cases that run at the same time keep their numbers apart.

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
   `-DxlTestNoColor`, then run from the repository root; a program passes when it exits 0. The
   line gives the build and run times.

The test programs read the stdlib from its unit: the harness writes it once with
`xlc --emit=unit std` and passes `--unit std=FILE`, so std is not compiled again for every
program. `--source` compiles std from its source instead. When the compiler's `--help` lists
`--verify-mir`, the test programs and the std unit are built with it; an older compiler, such as
the released one, is run without it.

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
