# Benchmarks

bench/ holds xlang programs that measure two things: how fast xlc builds a program, and how fast
the program it builds runs. They are plain programs on the stdlib: no test framework, no OS
specific code. The harness builds and runs them (`bench programs`, docs/harness.md).

```
bun tools/harness/main.ts bench programs                 # every program, build/xlc
bun tools/harness/main.ts bench programs algo/sort -n 10
bun tools/harness/main.ts bench programs --xlc build/stage3/xlc --json build/bench.json
```

## Layout

- bench/lib: code the programs share, not a program. bench.xl gives the clock (`now`), the case
  line (`report`) and a fixed pseudo-random source (`rng`, xorshift64*).
- bench/algo: algorithms, several cases per program: sort, search, hash, primes, graph, dp,
  strings, numeric.
- bench/lang: language and stdlib forms, one checksum per program: loops, recursion, structs,
  vecs, hashmap.

A program is bench/GROUP/NAME.xl; its Rust twin, when there is one, is bench/GROUP/NAME.rs. The
harness names it GROUP/NAME. A new group is a new directory; the harness finds it.

## What is measured

- Build: the compiler under test builds each program `--build-runs` times. The table gives the
  median wall time and the size of the binary. The twin is built by `rustc -O`.
- Whole run: each binary runs WARMUP times unmeasured, then RUNS times; the median wall time of
  the process, start and exit included.
- Cases: a program times its own cases and prints them. The harness takes the median of each
  case over the runs. This is the speed of one algorithm, free of process start, input setup and
  the other cases.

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

The xlang program and its twin MUST print the same text, the same case names in the same order
and the same checksums: `bench programs` fails when they differ, so a twin also checks that xlc
computed the right result.

## Rules for a program

- The input is made in the program from a fixed seed (`rng`), never read from a file or the
  OS. Its result is the same on every OS and CPU.
- Setup that is not the algorithm stays outside the timed part.
- A case SHOULD run between 10 ms and 500 ms on a current machine.
- Integer arithmetic wraps; the twin uses `wrapping_*` where xlang may overflow. Floating point
  results are made exact (sums of small multiples of a power of two) or counted, so both sides
  agree bit for bit.
- The twin is the same algorithm written the plain way in Rust, not a faster one.
