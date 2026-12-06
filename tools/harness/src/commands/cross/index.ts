import { defineCommand, groups } from "../../cli";
import { cross as action, type CrossOptions, TARGETS } from "./action";

export const cross = defineCommand<CrossOptions>({
  name: "cross [xlc-and-targets...]",
  summary: "the self-host chain for the other targets, on a Mac",
  group: groups.tests,
  details:
    "The compiler under test (the first operand that is no target, else $XLC, else build/xlc) " +
    "cross-builds xlc for each target (stage 1x); stage 1x builds stage 2 in the target's " +
    "environment and stage 2 builds stage 3 there. Stages 2 and 3 must be the same bytes, and so " +
    "must stages 1x and 2. A target whose environment is missing is skipped, not failed. CI does " +
    "not run it.",
  notes: [
    `Targets (default: all; ${TARGETS.join(", ")}):`,
    "  macos-x86_64    x86_64-apple-darwin under Rosetta (`arch -x86_64`), on an arm64 Mac",
    "  linux-x86_64    x86_64-unknown-linux-gnu in Docker (linux/amd64), image alpine:3.22",
    "  linux-arm64     aarch64-unknown-linux-gnu in Docker (linux/arm64), image alpine:3.22",
    "  windows-x86_64  x86_64-pc-windows-msvc under CrossOver (`cxrun`), a Mac path P is Z:P",
  ],
  examples: [
    { command: "cross build/xlc", what: "every target whose environment is here" },
    { command: "cross -k build/cross build/xlc macos-x86_64", what: "Rosetta only; keep the stages" },
  ],
  options: (c) => c.option("-k, --keep <dir>", "keep the stages and their logs in <dir> (a target's old ones are removed first)"),
  action,
});
