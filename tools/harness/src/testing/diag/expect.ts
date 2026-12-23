// What a diag program expects, from its comments (docs/harness.md):
//   // expect: error[E0716]        on this line
//   // expect: error[E0716]@5      at column 5 of this line
//   // expect-file: warning[W0301] on any line or on none
//   // expect-message: text        the output holds the text

export interface Expectations {
  /** `error[E0716] 6` or `error[E0716] 6:5`. */
  lines: Set<string>;
  /** `warning[W0301]`. */
  file: Set<string>;
  messages: string[];
  /** Whether an error is expected: the run must then exit 1. */
  error: boolean;
}

const CODE = /(error|warning)\[[EW][0-9]+\](@[0-9]+)?/g;

export function parseExpectations(text: string): Expectations {
  const e: Expectations = { lines: new Set(), file: new Set(), messages: [], error: false };
  text.split("\n").forEach((line, n) => {
    const message = /\/\/ expect-message: (.*)/.exec(line);
    if (message) e.messages.push(message[1]!);
    const fileAt = line.indexOf("// expect-file:");
    const lineAt = fileAt < 0 ? line.indexOf("// expect:") : -1;
    if (fileAt < 0 && lineAt < 0) return;
    const rest = fileAt >= 0 ? line.slice(fileAt + 15) : line.slice(lineAt + 10);
    for (const m of rest.matchAll(CODE)) {
      const [code, col] = m[0].split("@") as [string, string | undefined];
      if (code.startsWith("error")) e.error = true;
      if (fileAt >= 0) e.file.add(code);
      else e.lines.add(`${code} ${n + 1}${col ? `:${col}` : ""}`);
    }
  });
  return e;
}

export const isEmpty = (e: Expectations): boolean =>
  e.lines.size === 0 && e.file.size === 0 && e.messages.length === 0;
