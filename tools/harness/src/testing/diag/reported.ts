/** One diagnostic of an `xlc --check` run. Line and column are 0 when it has none in the program. */
export interface Reported {
  code: string;
  line: number;
  column: number;
}

/**
 * The diagnostics in the output: a line `error[E0716]: ...`, its location `FILE:LINE:COL` on the
 * next line. A location in another file than `base` counts as none.
 */
export function parseReported(base: string, output: string): Reported[] {
  const lines = output.split("\n");
  const got: Reported[] = [];
  for (let i = 0; i < lines.length; i++) {
    const head = /^(error|warning)\[[EW][0-9]+\]/.exec(lines[i]!);
    if (!head) continue;
    const at = lines[++i];
    const m = at?.match(/:([0-9]+):([0-9]+)[ \t\r]*$/);
    const here = m && at!.replace(/\\/g, "/").includes(`${base}:${m[1]}:`);
    got.push({ code: head[0], line: here ? Number(m[1]) : 0, column: here ? Number(m[2]) : 0 });
  }
  return got;
}
