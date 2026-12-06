import { defineCommand, groups } from "../../cli";
import { log } from "../../lib/output";

export const flags = defineCommand({
  name: "flags",
  summary: "print the xlc flags that give a program the stdlib, one per line",
  group: groups.toolchain,
  details: "For a build by hand: `xlc prog.xl $(bun tools/harness/main.ts flags) -o prog`.",
  async action({ toolchain }) {
    await log.raw(`${(await toolchain.stdFlags()).join("\n")}\n`);
    return 0;
  },
});
