import { defineCommand, groups } from "../../cli";
import { log } from "../../lib/output";
import { releasedVersion } from "../../toolchain";

export const xlcVersion = defineCommand({
  name: "xlc-version",
  summary: "print the version of the released xlc: the pinned one, or the newest published release",
  group: groups.toolchain,
  details: "Nothing is downloaded. CI keys the toolchain cache with it.",
  async action() {
    await log.raw(`${await releasedVersion()}\n`);
    return 0;
  },
});
