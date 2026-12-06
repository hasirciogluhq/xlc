import { defineCommand, groups, positiveInt } from "../../cli";
import { host } from "../../lib/host";
import { selfhost as action } from "./action";
import { parseShard, PARTS, type SelfhostOptions } from "./options";

export const selfhost = defineCommand<SelfhostOptions>({
  name: "selfhost [xlc]",
  summary: "the self-host check: xlc builds itself to the same bytes, and its checks",
  group: groups.tests,
  details:
    "The compiler under test is the operand, else $XLC, else build/xlc. It builds this tree " +
    "(stage 2), stage 2 builds it again (stage 3), and the two must be the same bytes. The checks " +
    "after the chain run at the same time and share the -j CPUs. Every step prints a start line " +
    "and an end line with its wall time, CPU time and peak memory; while checks run, a line about " +
    "every 30 seconds names each one with its time and progress.",
  notes: [
    `Parts (--only, separated by commas; ${PARTS.join(", ")}):`,
    "  chain    stages 2 and 3, the fixpoint, and stage 3 checks the tree for i686",
    "  stage1   the unit and e2e tests of stage 1 (needs --stage1)",
    "  stage3   the unit and e2e tests of stage 3",
    "  diff     stage 1 against stage 3 on every test input (needs --stage1; --shard splits it)",
    "  digests  stage 3 compiles the tree for every target; the SHA-256 of each object to --digests",
    "  xl       stage 3 builds the xl tool from --xl <dir> (else $XL_SOURCE; none: skipped)",
    "Default: chain, stage3 and xl; --stage1 adds stage1 and diff; --digests adds digests, and so",
    "does diff when --digests is given. Without chain, --stage3 names the stage 3 to check.",
  ],
  examples: [
    { command: "selfhost build/xlc", what: "the chain, then unit and e2e of stage 3" },
    { command: "selfhost --only chain -o build/stage3/xlc build/xlc", what: "what the CI build job runs" },
    { command: "selfhost --stage1 --only diff --shard 1/3 --stage3 build/stage3/xlc build/xlc", what: "a third of the diff" },
  ],
  options: (c) =>
    c
      .option("-o, --out <file>", "copy stage 3 to <file> when every check passed (needs chain)")
      .option("--xl <dir>", "the xlang checkout whose xl tool stage 3 builds (default: $XL_SOURCE)")
      .option("--stage1", "the compiler under test is stage 1 of this tree: test it and diff it")
      .option("--digests <file>", "write the digests of stage 3's objects of the tree here")
      .option("-j, --jobs <n>", "the CPUs the checks share", positiveInt, host.cpus)
      .option("--only <parts>", "the parts to run, separated by commas")
      .option("--stage3 <file>", "the stage 3 to check when chain is not run")
      .option("--shard <K/N>", "run only the K-th of N even parts of the diff inputs", parseShard),
  action,
});
