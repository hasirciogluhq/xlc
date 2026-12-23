import { defineCommand, groups, positiveInt } from "../../../cli";
import { fail } from "../../../lib/errors";
import { seriesOptions } from "../shared/options";
import { benchCompare, type CompareOptions } from "./action";
import { type Mode, MODES, modeText } from "../../../lib/cmd";
import { type Lang, LANGS } from "./measure";

function langs(v: string): Lang[] {
  const all = v.split(",") as Lang[];
  const bad = all.find((l) => !LANGS.includes(l));
  return bad ? fail(`no language ${bad}: ${LANGS.join(", ")}`) : all;
}

function mode(v: string): Mode {
  return MODES.find((m) => m === v) ?? fail(`no mode ${v}: ${MODES.join(", ")}`);
}

export const compare = defineCommand<CompareOptions>({
  name: "compare [patterns...]",
  summary: "build bench/cmp/NAME/NAME.xl and its Rust, Go, C, C++ and Python twins in one build mode; compare each case run alone",
  group: groups.measure,
  details:
    "Each bench/cmp/NAME/NAME.xl is built with the stdlib by the compiler under test, its " +
    "twins by rustc, go, clang and clang++ in the same `--mode`, `build-runs` times " +
    "each, and once more by xlc with --time-passes. Then every case runs alone in its own process " +
    "(the program gets the case index as its argument), `warmup` times unmeasured and `runs` times, " +
    "the languages taking turns; Python runs `py-runs` times. With --base a second xlc takes turns with them. " +
    "The tables give the compiler's time, CPU and memory, the binary and its sections, the xlc " +
    "stages, the time, CPU time, memory, faults and context switches each case measured itself, " +
    "and the wall time, CPU time and peak memory of its process. The languages must print the same " +
    "checksums: the command fails when they differ. A pattern keeps the programs whose GROUP/NAME " +
    "holds it. A run whose cases vary too much is not recorded. bench/util (the compiler's src/util against the Rust and Go standard libraries) " +
    "runs only when a pattern names it.",
  examples: [
    { command: "bench compare", what: "every bench/cmp program with build/xlc" },
    { command: "bench compare sort10 -n 10", what: "one program, 10 runs of each case" },
    { command: "bench compare util/", what: "every bench/util program" },
    { command: "bench compare hashmap --mode debug", what: modeText("debug") },
    { command: "bench compare --markdown build/cmp.md", what: "also write the tables as Markdown" },
    { command: "bench compare --xlc build/xlc --record rc14", what: "keep the run in bench/history/rc14" },
  ],
  options: (c) =>
    seriesOptions(c, 5)
      .option("--xlc <file>", "the compiler (default: $XLC, else build/xlc)")
      .option("--build-runs <n>", "measured builds of each program and language", positiveInt, 3)
      .option("--markdown <file>", "also write the tables as Markdown")
      .option("--record <name>", "keep the results and what made them in bench/history/NAME")
      .option("--langs <list>", `the languages, of ${LANGS.join(",")}`, langs, [...LANGS])
      .option("--mode <mode>", `${MODES.join(", ")}: how every language builds`, mode, "release" as Mode)
      .option("--py-runs <n>", "measured runs of each Python case", positiveInt, 1)
      .option("--base <file>", "another xlc, measured in turns with the first and beside the same twins")
      .option("--base-json <file>", "the results of --base as JSON")
      .option("--base-markdown <file>", "the tables of --base as Markdown")
      .option("--base-record <name>", "keep the results of --base in bench/history/NAME")
      .option("--history <dir>", "the folder of the records (default: bench/history)")
      .option("--allow-noise", "record the run even when the machine was not steady")
      .option("--note <text>", "with --record: a note kept in meta.json, such as how xlc was built"),
  action: benchCompare,
});
