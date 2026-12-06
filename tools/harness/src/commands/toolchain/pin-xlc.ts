// Moves the xlc pin of tools/harness/toolchain.json forward. The release job of ci.yml runs it
// after it publishes a release and pushes the change to main, so the next run builds with that
// release. Only the file is read: the environment overrides of pin.ts do not count here.
import { defineCommand, groups } from "../../cli";
import { fail } from "../../lib/errors";
import { readText, write } from "../../lib/fs";
import { log } from "../../lib/output";
import { repo } from "../../lib/paths";
import { LATEST } from "../../toolchain";

const VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

export const pinXlc = defineCommand({
  name: "pin-xlc <version>",
  summary: "pin the released xlc of tools/harness/toolchain.json to a newer version",
  group: groups.toolchain,
  details:
    "The file changes only when the version is newer than the pin, in semver order; an older or equal " +
    "version, or a pin of `latest`, leaves it as it is. The release job of CI runs it after publishing.",
  examples: [{ command: "pin-xlc 1.0.0-rc.14", what: "pin xlc v1.0.0-rc.14 if it is newer" }],
  async action({ args }) {
    const version = String(args[0]).replace(/^v/, "");
    if (!VERSION.test(version)) fail(`${version} is not a release version`);
    const file = repo.path("tools", "harness", "toolchain.json");
    const json = JSON.parse(await readText(file));
    const current: string = json.xlc.version;
    if (current === LATEST) {
      log.note(`toolchain.json takes the newest release (${LATEST}); kept`);
    } else if (Bun.semver.order(version, current) <= 0) {
      log.note(`toolchain.json pins xlc ${current}, not older than ${version}; kept`);
    } else {
      json.xlc.version = version;
      await write(file, `${JSON.stringify(json, null, 2)}\n`);
      log.note(`toolchain.json pins xlc ${version} (was ${current})`);
    }
    return 0;
  },
});
