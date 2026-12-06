import { defineCommand, groups, positiveInt } from "../../../cli";
import { seriesOptions } from "../shared/options";
import { benchPrograms, type ProgramsOptions } from "./action";

export const programs = defineCommand<ProgramsOptions>({
  name: "programs [patterns...]",
  summary: "build and run bench/GROUP/NAME/NAME.xl and their Rust (rustc -O) and Go twins; compare build, run and case times",
  group: groups.measure,
  details:
    "Each bench/GROUP/NAME/NAME.xl (bench/lib and bench/cmp excepted) is built with the stdlib by " +
    "the compiler under test `build-runs` times, its twin NAME.rs by `rustc -O` when rustc is on " +
    "PATH and NAME.go by `go build` when go is. Every binary runs `warmup` times unmeasured, then " +
    "`runs` times, in a temp directory. A program prints `case NAME NS CHECKSUM` for each case it " +
    "times itself (docs/bench.md). The first table gives the build, the binary and the whole run " +
    "of each program; the second the time of each case. The twins must print the same text and " +
    "checksums as xlc: the command fails when they differ. A pattern keeps the programs whose " +
    "GROUP/NAME holds it.",
  examples: [
    { command: "bench programs", what: "every program with build/xlc" },
    { command: "bench programs algo/sort lang/loops -n 10", what: "two programs, 10 runs each" },
    { command: "bench programs algo --no-go --build-runs 5", what: "the algorithm group alone, no Go, 5 builds each" },
  ],
  options: (c) =>
    seriesOptions(c, 5)
      .option("--xlc <file>", "the compiler (default: $XLC, else build/xlc)")
      .option("--build-runs <n>", "measured builds of each program", positiveInt, 3)
      .option("--no-rust", "skip the Rust twins")
      .option("--no-go", "skip the Go twins"),
  action: benchPrograms,
});
