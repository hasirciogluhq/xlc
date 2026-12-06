import { type Expectations, isEmpty } from "./expect";
import type { Reported } from "./reported";

/**
 * The problems of one run: every expected diagnostic must be reported, nothing else, no line and
 * column twice, and the output must hold every expected message.
 */
export function judge(want: Expectations, got: readonly Reported[], output: string): string[] {
  const problems: string[] = [];
  if (isEmpty(want)) problems.push("no `// expect:` comment in the program");
  const seen = new Set<string>(), seenLine = new Set<string>(), seenFile = new Set<string>();
  for (const { code, line, column } of got) {
    const at = `${code} ${line}`, atCol = `${code} ${line}:${column}`;
    if (line !== 0 && seen.has(atCol)) problems.push(`reported twice: ${code} on line ${line}`);
    seen.add(atCol);
    if (want.lines.has(atCol)) seenLine.add(atCol);
    else if (want.lines.has(at)) seenLine.add(at);
    else if (want.file.has(code)) seenFile.add(code);
    else problems.push(`not expected: ${code} on line ${line} column ${column}`);
  }
  for (const k of want.lines) {
    if (seenLine.has(k)) continue;
    const [code, at] = k.split(" ") as [string, string];
    problems.push(`missing: ${code} on line ${at.replace(":", " column ")}`);
  }
  for (const code of want.file) if (!seenFile.has(code)) problems.push(`missing: ${code}`);
  for (const m of want.messages) if (!output.includes(m)) problems.push(`missing message: ${m}`);
  return problems.map((p) => `  ${p}`);
}
