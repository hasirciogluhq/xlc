import { collect, defineCommand, groups } from "../../cli";
import { runProgram, type RunOptions } from "./action";

export const run = defineCommand<RunOptions>({
  name: "run <file> [args...]",
  summary: "build a program with the stdlib and run it",
  group: groups.build,
  details: "The program gets the arguments after the file; put them after `--` when one starts with `-`.",
  examples: [
    { command: "run test/native/encode.xl", what: "with $XLC, else the released xlc" },
    { command: "run --xlc build/xlc -f -O0 prog.xl -- a b", what: "another compiler, an xlc flag, program arguments" },
  ],
  options: (c) =>
    c
      .option("--xlc <file>", "the compiler (default: $XLC, else the released xlc)")
      .option("-f, --flag <flag>", "a flag for xlc; repeat it for more", collect, [])
      .option("--no-cache", "build the program also when build/harness/run has it")
      .option("--raw", "give the program stdin, stdout and stderr as they are, without the clock", false),
  action: runProgram,
});
