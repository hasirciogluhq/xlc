import { defineCommand, groups, positiveInt } from "../../cli";
import { host } from "../../lib/host";
import { fuzz as action, type FuzzOptions } from "./action";

export const fuzz = defineCommand<FuzzOptions>({
  name: "fuzz [xlc]",
  summary: "random programs whose output is known, built and run by a compiler",
  group: groups.tests,
  details:
    "Each seed makes one program. An interpreter in the harness computes what it must print: every " +
    "object made, read and dropped, and every number. The compiler under test (the operand, else $XLC, " +
    "else build/xlc) builds it in each of the ways, and a different output, a refused program or a " +
    "compiler that crashes or hangs is a failure. The same seeds give the same programs on every host.",
  notes: [
    "Ways:",
    "  O0       -O0, std read from its unit",
    "  O1 O2 O3 the level, std compiled from its source",
    "  inc      -O0 --incremental",
    "  arm64    -O2 for arm64 Linux, run by qemu-aarch64",
  ],
  examples: [
    { command: "fuzz -n 150 build/xlc", what: "the seeds CI runs" },
    { command: "fuzz --seed 5000 -n 2000 --ways O0,O2 build/xlc", what: "2000 other programs, at two levels" },
    { command: "fuzz --seed 5123 -n 1 --reduce build/xlc", what: "one program, cut down to what still fails" },
    { command: "fuzz --seed 5123 -n 1 --print build/xlc", what: "the source of one program; nothing is built" },
  ],
  options: (c) =>
    c
      .option("--xlc <file>", "the compiler under test")
      .option("-j, --jobs <n>", "programs at a time", positiveInt, host.cpus)
      .option("-s, --seed <n>", "the first seed", positiveInt, 1)
      .option("-n, --count <n>", "how many seeds", positiveInt, 200)
      .option("--ways <list>", "how each program is built, separated by commas", "O0")
      .option("--strict", "the order of drops that follow each other must be right too")
      .option("--reduce", "cut the first program of each kind of failure down")
      .option("--reduce-seconds <n>", "how long one program is cut down", positiveInt, 60)
      .option("--print", "print the programs and build nothing"),
  action,
});
