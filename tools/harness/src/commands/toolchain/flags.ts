import { defineCommand, groups } from "../../cli";
import { log } from "../../lib/output";

export const flags = defineCommand({
  name: "flags",
  summary: "print the xlc flags that give a program the stdlib, one per line",
  group: groups.toolchain,
  details: "The test scripts read them: test/selfhost/run.sh, cross.sh and diff.sh.",
  async action({ toolchain }) {
    await log.print(`${(await toolchain.stdFlags()).join("\n")}\n`);
    return 0;
  },
});
