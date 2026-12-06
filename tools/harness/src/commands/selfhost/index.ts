import { defineCommand, groups } from "../../cli";
import { bashScript } from "../../lib/cmd";

export const selfhost = defineCommand({
  name: "selfhost",
  summary: "the self-host check (test/selfhost/run.sh): xlc builds itself to the same bytes",
  group: groups.tests,
  details: "Every argument goes to the script; its header lists them (--stage1, --only, -o, --xl, --digests).",
  raw: true,
  examples: [
    { command: "selfhost build/xlc", what: "the chain, then unit and e2e of stage 3" },
    { command: "selfhost --only chain -o build/stage3/xlc build/xlc", what: "what the CI build job runs" },
  ],
  async action({ rest, toolchain }) {
    return bashScript("test/selfhost/run.sh", rest, await toolchain.scriptEnv());
  },
});
