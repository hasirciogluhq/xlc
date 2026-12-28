import { defineCommand, groups } from "../../cli";
import { exportsAction } from "./action";

export const exportsCommand = defineCommand({
  name: "exports <action> <files...>",
  summary: "the names the system DLLs of Windows export, as the source of xlc's own import tables",
  group: groups.build,
  details:
    "`read OUT` runs on Windows and writes what each DLL exports to OUT: one line per name. `write IN...` puts such " +
    "files of an x64 and an arm64 system together into src/link/exports. The names come from the DLLs themselves " +
    "(docs/pc-windows-msvc/docs.md, section 12).",
  examples: [
    { command: "exports read build/exports.txt", what: "on Windows" },
    { command: "exports write build/x64.txt build/arm64.txt", what: "makes the tables again" },
  ],
  action: ({ args }) => exportsAction(args[0] as string, args[1] as string[]),
});
