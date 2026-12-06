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
  HARNESS_STD_REPOSITORY  another clone source of xl-std
  NO_COLOR                no colors

The toolchain is pinned in tools/harness/toolchain.json and kept in build/harness.
More: docs/harness.md
`;
