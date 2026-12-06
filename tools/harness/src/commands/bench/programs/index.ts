import { defineCommand, groups } from "../../../cli";
import { seriesOptions } from "../shared/options";
import { benchPrograms, type ProgramsOptions } from "./action";

export const programs = defineCommand<ProgramsOptions>({
  name: "programs [patterns...]",
  summary: "build and run test/bench/*.xl and their Rust twins (rustc -O); compare the times",
  group: groups.measure,
  details:
    "Each NAME.xl is built with the stdlib by the compiler under test, its twin NAME.rs by " +
    "`rustc -O` when rustc is on PATH. Both binaries run `warmup` times unmeasured, then `runs` " +
    "times. Both must print the same: the command fails when they differ.",
  examples: [
    { command: "bench programs", what: "every program with build/xlc" },
    { command: "bench programs loops hashmap -n 10", what: "two programs, 10 runs each" },
  ],
  options: (c) =>
    seriesOptions(c, 5)
      .option("--xlc <file>", "the compiler (default: $XLC, else build/xlc)")
      .option("--no-rust", "skip the Rust twins"),
  action: benchPrograms,
});
