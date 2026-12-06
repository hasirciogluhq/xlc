import { defineCommand, groups } from "../../cli";
import { log } from "../../lib/output";

export const xlc = defineCommand({
  name: "xlc",
  summary: "print the path of the released xlc",
  group: groups.toolchain,
  async action({ toolchain }) {
    await log.print(`${(await toolchain.releasedXlc()).path}\n`);
    return 0;
  },
});
