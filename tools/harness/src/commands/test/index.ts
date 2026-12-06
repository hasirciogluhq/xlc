import { defineCommand, groups } from "../../cli";
import { host } from "../../lib/host";
import { runE2e } from "../e2e/action";
import { unit } from "../unit/action";

export const test = defineCommand({
  name: "test [xlc]",
  summary: "unit, then e2e",
  group: groups.tests,
  examples: [{ command: "test", what: "both with build/xlc" }],
  async action(ctx) {
    const xlc = await ctx.toolchain.compilerUnderTest(ctx.args[0] as string | undefined);
    const u = await unit({ ...ctx, opts: { jobs: host.cpus, xlc: xlc.path }, args: [[]] });
    const e = await runE2e({ xlc, toolchain: ctx.toolchain, jobs: host.cpus });
    return u || e;
  },
});
