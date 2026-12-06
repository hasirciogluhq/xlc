import { defineCommand, groups } from "../../cli";
import { bashScript } from "../../lib/cmd";
import { host } from "../../lib/host";
import { unit } from "../unit/action";

export const test = defineCommand({
  name: "test [xlc]",
  summary: "unit, then e2e",
  group: groups.tests,
  examples: [{ command: "test", what: "both with build/xlc" }],
  async action(ctx) {
    const xlc = await ctx.toolchain.compilerUnderTest(ctx.args[0] as string | undefined);
    const u = await unit({ ...ctx, opts: { jobs: host.cpus, xlc: xlc.path }, args: [[]] });
    const e = await bashScript("test/e2e/run.sh", [xlc.path], await ctx.toolchain.scriptEnv());
    return u || e;
  },
});
