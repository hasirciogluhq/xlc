import { defineCommand, groups } from "../../cli";
import { build as action, type BuildOptions } from "./action";

export const build = defineCommand<BuildOptions>({
  name: "build [xlc-flags...]",
  summary: "build the compiler, src/main.xl, with the stdlib",
  group: groups.build,
  details:
    "The released xlc of toolchain.json builds the tree (stage 1) unless --xlc names another compiler. " +
    "Flags the harness does not know go to xlc: put them after `--` when one takes a value.",
  allowUnknown: true,
  examples: [
    { command: "build", what: "build/xlc with the released xlc" },
    { command: "build -o build/x/xlc --xlc build/xlc", what: "stage 2: the tree's compiler builds the tree" },
    { command: "build -- -O0", what: "pass a flag to xlc" },
  ],
  options: (c) =>
    c
      .option("-o, --out <file>", "the output (default: build/xlc)")
      .option("--xlc <file>", "the compiler that builds (default: the released xlc)"),
  action,
});
