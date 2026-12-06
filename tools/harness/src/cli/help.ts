// Help text shared by the commands.
import { style } from "../lib/output";

export interface Example {
  command: string;
  what: string;
}

/** The "Examples:" block of a command's help. */
export function examples(list: readonly Example[]): string {
  if (list.length === 0) return "";
  const width = Math.max(...list.map((e) => e.command.length));
  const lines = list.map((e) => `  ${style().cyan(`h ${e.command.padEnd(width)}`)}  ${e.what}`);
  return `\nExamples (h is \`bun tools/harness/main.ts\`):\n${lines.join("\n")}\n`;
}

/** The headings the commands are grouped under in `harness help`. */
export const groups = {
  toolchain: "Toolchain:",
  build: "Build and run:",
  tests: "Tests:",
  measure: "Measure:",
} as const;

export const rootFooter = `
Environment:
  XLC                     the compiler a test command checks (default: build/xlc)
  HARNESS_XLC             a released xlc already on disk, instead of the download
  HARNESS_STD             a stdlib import root, instead of the clone
  HARNESS_XLC_VERSION     the released xlc to fetch (a version, or latest)
  HARNESS_XLC_REPOSITORY  another git repository whose v* tags name the xlc releases
  HARNESS_XLC_RELEASES    another base URL of the xlc release downloads
  HARNESS_STD_REPOSITORY  another clone source of xl-std
  HARNESS_STD_TAG         the xl-std tag to clone, with HARNESS_STD_COMMIT its commit
  NO_COLOR                no colors

The toolchain is pinned in tools/harness/toolchain.json, each field replaced by its variable
above when that is set, and kept in build/harness. CI moves the xlc pin to each release; an
xlc version of latest takes the newest published release, release candidates included.
More: docs/harness.md
`;
