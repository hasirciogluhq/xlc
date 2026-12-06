import { defineCommand, groups } from "../../cli";
import { log } from "../../lib/output";

export const setup = defineCommand({
  name: "setup",
  summary: "fetch the released xlc and the stdlib of tools/harness/toolchain.json",
  group: groups.toolchain,
  details: "Both are fetched at once into build/harness and checked: the xlc archive against the release's checksums.txt, the stdlib clone against the pinned commit. The xlc is the newest published release unless a version is pinned.",
  examples: [{ command: "setup", what: "fetch, then print where they are" }],
  async action({ toolchain }) {
    const { xlc, std } = await toolchain.setup();
    await log.print(`xlc  ${xlc.path}\nstd  ${std}\n`);
    return 0;
  },
});
