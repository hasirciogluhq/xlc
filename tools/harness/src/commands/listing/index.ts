import { readFile, writeFile } from "node:fs/promises";
import { join } from "pathe";
import { defineCommand, groups } from "../../cli";
import { log } from "../../lib/output";
import { repo } from "../../lib/paths";
import { fill, type Machine } from "./listing";

export const listingCommand = defineCommand({
  name: "listing",
  summary: "the bytes of the instructions in src/link/crt, made again with llvm-mc",
  group: groups.build,
  details:
    "The C runtime parts that xlc links with `--crt=ucrt` are listings: bytes left of `;`, the instruction right of it. " +
    "This writes the left side from the right one. `bun test tools` fails when they differ.",
  examples: [{ command: "listing", what: "after an instruction was changed" }],
  action: async () => {
    for (const machine of ["x64", "arm64"] satisfies Machine[]) {
      const path = join(repo.root, `src/link/crt/${machine}.xl`);
      const before = await readFile(path, "utf8");
      const after = await fill(before, machine);
      if (after !== before) await writeFile(path, after);
      await log.print(`${path}: ${after === before ? "unchanged" : "written"}\n`);
    }
    return 0;
  },
});
