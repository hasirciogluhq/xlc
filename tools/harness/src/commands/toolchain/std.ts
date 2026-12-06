import { defineCommand, groups } from "../../cli";
import { log } from "../../lib/output";

export const std = defineCommand({
  name: "std",
  summary: "print the stdlib import root",
  group: groups.toolchain,
  examples: [{ command: "std", what: "for XLANG_STD=$(h std)" }],
  async action({ toolchain }) {
    await log.print(`${await toolchain.std()}\n`);
    return 0;
  },
});
