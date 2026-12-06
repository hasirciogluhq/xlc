import { collect, defineCommand, groups, positiveInt } from "../../../cli";
import { seriesOptions } from "../shared/options";
import { benchSelf, type SelfOptions } from "./action";

export const self = defineCommand<SelfOptions>({
  name: "self [xlc-flags...]",
  summary: "how long compilers take to build the compiler (or --file), with CPU and memory",
  group: groups.measure,
  details:
    "Each compiler builds the file with the stdlib `warmup` times unmeasured, then `runs` times. " +
    "The table gives the median wall time and its deviation, the fastest run, CPU time, peak " +
    "memory, the output size, and the time against the first compiler. With --budget the command " +
    "fails when a median is over it, so CI can hold the build time.",
  allowUnknown: true,
  examples: [
    { command: "bench self", what: "build/xlc builds src/main.xl" },
    { command: "bench self --xlc released --xlc build/xlc", what: "the tree's compiler against the released one" },
    { command: "bench self -n 10 --budget 5000 --json build/self.json", what: "fail over 5 s; keep the numbers" },
  ],
  options: (c) =>
    seriesOptions(c, 5)
      .option("--xlc <file>", "a compiler to measure, or `released`; repeat it to compare (default: build/xlc)", collect)
      .option("--file <file>", "the program to build (default: src/main.xl)")
      .option("--budget <ms>", "fail when a median wall time is over this", positiveInt),
  action: benchSelf,
});
