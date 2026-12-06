import { defineCommand, groups } from "../../cli";
import { bashScript } from "../../lib/cmd";

export const cross = defineCommand({
  name: "cross",
  summary: "the self-host chain for the other targets, on a Mac (test/selfhost/cross.sh)",
  group: groups.tests,
  details: "Every argument goes to the script; its header says what each target needs.",
  raw: true,
  async action({ rest, toolchain }) {
    return bashScript("test/selfhost/cross.sh", rest, await toolchain.scriptEnv());
  },
});
