import { defineCommand, groups } from "../../cli";
import { bashScript } from "../../lib/cmd";

export const native = defineCommand({
  name: "native",
  summary: "the encoders against the system assembler (test/native/run.sh, macOS)",
  group: groups.tests,
  details: "Its programs are built by `harness run` with $XLC, else the released xlc. Arguments go to the script.",
  raw: true,
  async action({ rest, toolchain }) {
    const env = await toolchain.scriptEnv();
    if (!Bun.env.XLC) env.XLC = (await toolchain.releasedXlc()).path;
    return bashScript("test/native/run.sh", rest, env);
  },
});
