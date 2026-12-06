// A FileCheck of a few directives over the MIR text a compiler printed.
import type { Check } from "./directives";

export function matchChecks(checks: readonly Check[], output: string): string[] {
  const lines = output.split("\n");
  const problems: string[] = [];
  const pendingNot: string[] = [];
  let at = -1;
  /** The pending check-nots must not match in lines [from, to). */
  const settleNots = (from: number, to: number) => {
    for (const text of pendingNot) {
      for (let i = from; i < to; i++) {
        if (lines[i]!.includes(text)) problems.push(`  check-not \`${text}\` found on output line ${i + 1}: ${lines[i]}`);
      }
    }
    pendingNot.length = 0;
  };
  for (const { kind, text } of checks) {
    if (kind === "check-not") {
      pendingNot.push(text);
      continue;
    }
    const found =
      kind === "check-next"
        ? lines[at + 1]?.includes(text) ? at + 1 : -1
        : lines.findIndex((l, i) => i > at && l.includes(text));
    if (found < 0) {
      problems.push(`  ${kind} \`${text}\` not found after output line ${at + 1}`);
      return problems;
    }
    settleNots(at + 1, found);
    at = found;
  }
  settleNots(at + 1, lines.length);
  return problems;
}
