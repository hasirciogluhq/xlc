import { defineCommand, groups } from "../../cli";
import { bashScript } from "../../lib/cmd";

export const e2e = defineCommand({
  name: "e2e [xlc]",
  summary: "the e2e tests (test/e2e/run.sh): programs built, linked and run on the host",
  group: groups.tests,
  details: "The compiler is the operand, else $XLC, else build/xlc. The script gets XLANG_STD.",
  examples: [{ command: "e2e build/xlc", what: "the e2e tests of build/xlc" }],
  async action({ args, toolchain }) {
    const xlc = await toolchain.compilerUnderTest(args[0] as string | undefined);
    return bashScript("test/e2e/run.sh", [xlc.path], await toolchain.scriptEnv());
  },
});
