import { defineCommand, groups, positiveInt } from "../../../cli";
import { seriesOptions } from "../shared/options";
import { benchCompare, type CompareOptions } from "./action";

export const compare = defineCommand<CompareOptions>({
  name: "compare [patterns...]",
  summary: "build bench/cmp/NAME/NAME.xl and its Rust and Go twins in release mode; compare each case run alone",
  group: groups.measure,
  details:
    "Each bench/cmp/NAME/NAME.xl is built with the stdlib by the compiler under test at -O3, its " +
    "twin NAME.rs by `rustc -C opt-level=3` and NAME.go by `go build -trimpath`, `build-runs` times " +
    "each, and once more by xlc with --time-passes. Then every case runs alone in its own process " +
    "(the program gets the case index as its argument), `warmup` times unmeasured and `runs` times. " +
    "The tables give the compiler's time, CPU and memory, the binary and its sections, the xlc " +
    "stages, the time, CPU time, memory, faults and context switches each case measured itself, " +
    "and the wall time, CPU time and peak memory of its process. The languages must print the same " +
    "checksums: the command fails when they differ. A pattern keeps the programs whose GROUP/NAME " +
    "holds it. bench/util (the compiler's src/util against the Rust and Go standard libraries) " +
    "runs only when a pattern names it.",
  examples: [
    { command: "bench compare", what: "every bench/cmp program with build/xlc" },
    { command: "bench compare sort10 -n 10", what: "one program, 10 runs of each case" },
    { command: "bench compare util/", what: "every bench/util program" },
    { command: "bench compare --markdown build/cmp.md", what: "also write the tables as Markdown" },
    { command: "bench compare --xlc build/xlc --record rc14", what: "keep the run in bench/history/rc14" },
  ],
  options: (c) =>
    seriesOptions(c, 5)
      .option("--xlc <file>", "the compiler (default: $XLC, else build/xlc)")
      .option("--build-runs <n>", "measured builds of each program and language", positiveInt, 3)
      .option("--markdown <file>", "also write the tables as Markdown")
      .option("--record <name>", "keep the results and what made them in bench/history/NAME")
      .option("--note <text>", "with --record: a note kept in meta.json, such as how xlc was built"),
  action: benchCompare,
});
