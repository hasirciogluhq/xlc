# Benchmarks

bench/ holds xlang programs that measure two things: how fast xlc builds a program, and how fast
the program it builds runs. Each program has twins in other languages that do the same work and
print the same checksums: Rust and Go, and in bench/cmp also C, C++ and Python. They are plain programs on the stdlib: no test framework. The harness builds
and runs them (`bench programs`, `bench compare`, docs/harness.md).

```
bun tools/harness/main.ts bench programs                 # algo and lang, build/xlc
bun tools/harness/main.ts bench programs algo/sort -n 10
bun tools/harness/main.ts bench programs --xlc build/stage3/xlc --json build/bench.json
bun tools/harness/main.ts bench compare                  # cmp, release builds, each case alone
bun tools/harness/main.ts bench compare cmp/sort10 --markdown build/cmp.md
bun tools/harness/main.ts bench compare util/            # the compiler's own library
```

## Layout

Every program lives in a folder of its own, with one file per language:

```
bench/GROUP/NAME/NAME.xl    the xlang program
bench/GROUP/NAME/NAME.rs    its Rust twin
bench/GROUP/NAME/NAME.go    its Go twin
bench/GROUP/NAME/NAME.c     its C twin (bench/cmp)
bench/GROUP/NAME/NAME.cpp   its C++ twin (bench/cmp)
bench/GROUP/NAME/NAME.py    its Python twin (bench/cmp)
```

The harness names it GROUP/NAME. A twin that is missing is skipped. A new program is a new
folder and a new group a new directory; the harness finds them.

- bench/lib: code the programs share, not a program. lib/bench/bench.xl gives the clock (`now`),
  the case line (`report`), a fixed pseudo-random source (`rng`, xorshift64*) and the case
  selector (`selected`, `want`). bench.rs and bench.go beside it give the clock and the case line
  to the twins: a Rust twin takes it with `#[path = "../../lib/bench/bench.rs"] mod bench; use
  bench::Instant;` and reports with `bench::report`; the harness builds a Go twin with bench.go
  in its package, and the twin takes a start with `markNow()` and reports with `reportMark`. The
  twins carry their own Rng and case selector. bench.h gives C and C++ the clock, the case line,
  the Rng and the selector; bench.py gives Python the same.
- bench/algo: algorithms, several cases per program: sort, search, hash, primes, graph, dp,
  strings, numeric. Measured by `bench programs`.
- bench/lang: language and stdlib forms, one checksum per program: loops, recursion, structs,
  vecs, hashmap. Measured by `bench programs`.
- bench/cmp: the comparison of the six languages, measured by `bench compare`: sort10 (ten sorting
  algorithms), hash, hashmap, vec, memory, fileio, and the algorithms of bench/algo with a case
  selector. Each case runs in a process of its own, so its CPU time and peak memory are its own.
- bench/util: the compiler's own data structures and algorithms (src/util, docs/util.md) against
  what the Rust and Go standard libraries offer for the same job: intmap (IdMap), textmap
  (TextMap, TextIndex), sets (BitSet, SparseSet) and sort (radix sorts, argsorts, and records
  by a compare function, by keys and by a name). The xlang programs import src/util directly.
  `bench compare` measures this group only when a pattern names it (`util/`, `util/sort`);
  without a pattern it runs bench/cmp alone. `bench programs` never runs it.

## What is measured

`bench programs`:

- Build: the compiler under test builds each program `--build-runs` times at `-O2`. The table gives the
  median wall time and the size of the binary. The twins are built by `rustc -O` and `go build`.
- Whole run: each binary runs WARMUP times unmeasured, then RUNS times; the median wall time of
  the process, start and exit included.
- Cases: a program times its own cases and prints them. The harness takes the median of each
  case over the runs. This is the speed of one algorithm, free of process start, input setup and
  the other cases.

`bench compare` builds every language in the same mode. Python has no build. A record is always a
release run.

| `--mode` | xlc | rustc | go build | clang, clang++ |
| --- | --- | --- | --- | --- |
| `release` (default) | `-O3` | `-C opt-level=3` | `-trimpath` | `-O3` |
| `o2` | `-O2` | `-C opt-level=2` | `-trimpath` | `-O2` |
| `debug` | `-O0 -g` | `-C opt-level=0 -g` | `-trimpath -gcflags='all=-N -l'` | `-O0 -g` |

C is C17 and C++ is C++20. A language whose tool is missing is
skipped.

- Load: programs are measured strictly one at a time. Only builds of twins run beside each other,
  at most half of the cores less one; xlc builds alone, on three quarters of the cores. The cases
  start when other programs use less than a quarter of the CPU, or after 20 seconds.
- Turns: a case runs once in every language, then again in every language, so a load on the
  machine meets all of them. `--base XLC` puts a second xlc into the same turns, beside the same
  twins.
- Python has no build, and each of its cases runs once (`--py-runs`), without a warmup.
- Noise: a case is unsteady when its median is more than 15 percent over its best time. When more
  than a fifth of them are, `--record` writes nothing and the command fails; `--allow-noise`
  records anyway.

- Compiler: the wall time, CPU time and peak memory of the compiler over `--build-runs` builds.
  Go keeps a cache: each Go build compiles a copy of the source with its own last line, so the
  program is compiled every time and only the standard library comes from the cache, as for
  rustc. One more xlc build with `--time-passes` gives the time of each xlc stage (load, sema,
  hir, mir, analysis, opt, codegen, link) and of each optimization pass, with the bodies it
  changed.
- Binary: its size, its size after `strip`, and every segment and section (`size -m` on macOS,
  `size -A` elsewhere); the tables give the machine code (`__TEXT,__text`, `.text`) and the data.
- Each case runs alone, `NAME K` for case K. In the program: the time of the case and the case
  line fields (below): CPU time, user and system time, peak memory and how much the case raised
  it, page faults, context switches and block operations. Of the process: its wall time, CPU time
  (user and system), peak resident memory, context switches and block operations, which include
  the setup of the case and the start of the runtime.
- The JSON of `--json` and `--record` keeps every statistic (n, min, max, mean, median, stddev)
  and every sample of all of these.

## Report

The report of `bench compare` (the terminal, `--markdown` and results.md) opens with a summary: xl
against each other language (geometric means, cases slower by more than 5%, the worst case) and the
five cases furthest behind the fastest other language. Then comes one table per measurement, a
column per language. No table has more than 7 columns: a wider one is split into parts, and a
column without any value is left out. `bun test tools/harness` checks this.

## History

bench/history keeps runs of `bench compare`, one folder per run:

```
bench/history/NAME/meta.json      what made the results
bench/history/NAME/results.md     the report: a summary, then one table per measurement
bench/history/NAME/results.json   the numbers
bench/history/NAME/vs-OLD.md      NAME against the older record OLD, by `bench_full`
```

`bun tools/quick/main.ts bench_full rc.N [--old rc.M]` (docs/quick.md) records a release from its
released binary and compares it with an older one. It uses a record again when the machine, the
tools, the stdlib and the settings are the same, and never changes one. `bench_full current`
measures the tree and records nothing.

`bench compare --record NAME` writes the folder at the end of a run in which every checksum
agrees; it refuses a NAME that is already there. meta.json gives the date; the note of `--note`;
the xlc version and the sha256 of its binary; the commit, `git describe` and src changes of the
checkout at the time of the record (`tree`), which is not always the state xlc was built from,
so the note says how xlc was built; the stdlib tag and commit; the version of each language's tool; the
flags of each language; the OS, CPU and memory of the machine; and the runs, warmup and builds.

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
case NAME NANOSECONDS CHECKSUM KEY=VALUE...
```

NAME has no space. NANOSECONDS is the time of the case by the program's own clock. CHECKSUM is a
number computed from the result, so that the work cannot be skipped and a wrong result shows.
The KEY=VALUE fields are what the process used between `now()` and `report`, from getrusage(2)
taken at both ends:

- cpu_ns, user_ns, sys_ns: CPU time, user and system, in nanoseconds (microsecond resolution).
  Every thread counts: CPU time above the wall time is work on other threads, such as Go's GC.
- rss_peak: the peak resident memory of the process at the end of the case, in bytes.
- rss_grow: how much the case raised that peak, in bytes.
- minflt, majflt: page faults served without and with I/O.
- nvcsw, nivcsw: voluntary and involuntary context switches.
- inblock, oublock: block input and output operations.

The fields are the same in every language (bench/lib/bench), on macOS and Linux. The other
stdout lines are the text of the program. In xlang:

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
  would. C has none: its twins carry a plain growable array and hash map. No twin uses a library
  from outside its language. A Python twin writes the algorithm out and does not call a builtin
  that does the work in C, except in the std cases. A bench/util twin is the other language's standard library container or sort, since
  the point there is the choice a compiler makes.
- In a bench/util program each timed loop is a function that borrows its data and holds no value
  with a destructor. xlc keeps every value of a function that holds such a value in a stack slot,
  so a loop written in `main` beside a `Vec` measures the stack traffic and not the structure.
