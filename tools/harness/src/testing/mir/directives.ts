// The comments of a MIR test program:
//   // pass: NAME        the pass whose MIR is checked (default: opt)
//   // flags: F1 F2      more flags of the compiler
//   // check: T          T is on a line after the previous match
//   // check-next: T     T is on the line right after the previous match
//   // check-not: T      T is on no line between the matches around it (or to the end)

export type CheckKind = "check" | "check-next" | "check-not";

export interface Check {
  kind: CheckKind;
  text: string;
}

export interface MirDirectives {
  pass: string;
  flags: string[];
  checks: Check[];
}

/** The flags of the first `// flags:` comment of a test program. */
export function parseFlags(text: string): string[] {
  return /\/\/ flags: (.*)/.exec(text)?.[1]?.trim().split(/\s+/).filter(Boolean) ?? [];
}

export function parseDirectives(text: string): MirDirectives {
  return {
    pass: /\/\/ pass: (\S+)/.exec(text)?.[1] ?? "opt",
    flags: parseFlags(text),
    checks: [...text.matchAll(/\/\/ (check|check-next|check-not): (.*)/g)].map((m) => ({
      kind: m[1] as CheckKind,
      text: m[2]!.trim(),
    })),
  };
}
