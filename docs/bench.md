# Benchmarks

bench/ holds xlang programs that measure two things: how fast xlc builds a program, and how fast
the program it builds runs. Each program has twins in Rust and Go that do the same work and print
the same checksums. They are plain programs on the stdlib: no test framework. The harness builds
and runs them (`bench programs`, `bench compare`, docs/harness.md).

```
bun tools/harness/main.ts bench programs                 # algo and lang, build/xlc
bun tools/harness/main.ts bench programs algo/sort -n 10
bun tools/harness/main.ts bench programs --xlc build/stage3/xlc --json build/bench.json
bun tools/harness/main.ts bench compare                  # cmp, release builds, each case alone
bun tools/harness/main.ts bench compare cmp/sort10 --markdown build/cmp.md
```

## Layout

Every program lives in a folder of its own, with one file per language:

```
bench/GROUP/NAME/NAME.xl    the xlang program
bench/GROUP/NAME/NAME.rs    its Rust twin
bench/GROUP/NAME/NAME.go    its Go twin
```

The harness names it GROUP/NAME. A twin that is missing is skipped. A new program is a new
folder and a new group a new directory; the harness finds them.

- bench/lib: code the programs share, not a program. lib/bench/bench.xl gives the clock (`now`),
  the case line (`report`), a fixed pseudo-random source (`rng`, xorshift64*) and the case
  selector (`selected`, `want`). The Rust and Go twins carry their own copy of this code.
- bench/algo: algorithms, several cases per program: sort, search, hash, primes, graph, dp,
  strings, numeric. Measured by `bench programs`.
- bench/lang: language and stdlib forms, one checksum per program: loops, recursion, structs,
  vecs, hashmap. Measured by `bench programs`.
- bench/cmp: the three-language comparison, measured by `bench compare`: sort10 (ten sorting
  algorithms), hash, hashmap, vec, memory, fileio, and the algorithms of bench/algo with a case
  selector. Each case runs in a process of its own, so its CPU time and peak memory are its own.

## What is measured

`bench programs`:

- Build: the compiler under test builds each program `--build-runs` times. The table gives the
  median wall time and the size of the binary. The twins are built by `rustc -O` and `go build`.
- Whole run: each binary runs WARMUP times unmeasured, then RUNS times; the median wall time of
  the process, start and exit included.
- Cases: a program times its own cases and prints them. The harness takes the median of each
  case over the runs. This is the speed of one algorithm, free of process start, input setup and
  the other cases.

`bench compare`, in release mode: xlc `-O3`, `rustc -C opt-level=3`, `go build -trimpath`.

- Build: the median wall time of `--build-runs` builds, the binary size and its size after
  `strip`. Go keeps a cache: each Go build compiles a copy of the source with its own last line,
  so the program is compiled every time and only the standard library comes from the cache, as
  for rustc.
- Each case runs alone, `NAME K` for case K: the time the program measured, and the wall time,
  CPU time (user and system) and peak resident memory of the process. The process figures
  include the setup of the case and the start of the runtime.

## History

bench/history keeps runs of `bench compare`, one folder per run:

```
bench/history/NAME/meta.json      what made the results
bench/history/NAME/results.md     the tables
bench/history/NAME/results.json   the numbers
```

`bench compare --record NAME` writes the folder at the end of a run in which every checksum
agrees; it refuses a NAME that is already there. meta.json gives the date; the xlc version, the
sha256 of its binary, the commit and `git describe` of the tree and whether src had changes at
the time of the record; the stdlib tag and commit; the rustc and go versions; the flags of each
language; the OS, CPU and memory of the machine; and the runs, warmup and builds.

- rcN names the run of release candidate N, built from its tag. rc13 is the base.
- Any other name is a run between releases.

A record is compared with another only when its machine and settings are the same.

```
bun tools/harness/main.ts build -o build/xlc
bun tools/harness/main.ts bench compare --xlc build/xlc -n 5 -w 1 --build-runs 3 --record rc14
```

## Case lines

A case prints one line on stdout:

```
case NAME NANOSECONDS CHECKSUM
```

NAME has no space. NANOSECONDS is the time of the case by the program's own clock. CHECKSUM is a
number computed from the result, so that the work cannot be skipped and a wrong result shows.
The other stdout lines are the text of the program. In xlang:

```
local t0 = now()
local sum = work()
report("work", t0, sum)
```

The xlang program and its twins MUST print the same text, the same case names in the same order
and the same checksums: both commands fail when they differ, so a twin also checks that xlc
computed the right result.

## Case selector

A bench/cmp program takes an optional argument K, the 1-based index of a case, and then runs that
case alone, its setup included; without it, every case. Setup that only one case uses stays in
that case's block, so a case run alone holds only its own memory. In xlang:

```
@entry fn main(argc: i32, argv: **u8) -> i32 {
    local sel = selected(argc, argv)
    if want(sel, 1) {
        local v = fill(N, 1)
        local t0 = now()
        work(&v)
        report("work", t0, digest(&v))
    }
    return 0
}
```

## Rules for a program

- The input is made in the program from a fixed seed (`rng`), never read from the OS. Its result
  is the same on every OS and CPU. A bench/cmp/fileio case writes and reads files of its own in
  the current directory, which the harness makes a temp directory, and removes them.
- Setup that is not the algorithm stays outside the timed part.
- A case SHOULD run between 10 ms and 500 ms on a current machine.
- Integer arithmetic wraps; the Rust twin uses `wrapping_*` where xlang may overflow. Go wraps,
  but refuses a constant expression that overflows: such a value goes through a variable.
- Floating point results are made exact (sums of small multiples of a power of two) or counted,
  so every side agrees bit for bit. The Go compiler may fuse a multiply and an add into one FMA
  on arm64; an explicit `float64(...)` conversion of the product forbids it.
- The work of a case MUST stay observable: when an optimizer could drop or reorder it (a fill
  that is never read, a sum it may reorder), the case reads or folds the result in order, in
  every language alike.
- The twin is the same algorithm written the plain way, not a faster one. The std cases
  (`std-sort`, hash maps, `Vec` and `String`) use each language's standard library as a user
  would.
