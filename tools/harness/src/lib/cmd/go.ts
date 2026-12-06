export const go = {
  /** The go tool on PATH, or null. */
  find: (): string | null => Bun.which("go"),

  /** The command line `go build -trimpath -o OUT FILE`: Go's release build. */
  argv: (goPath: string, file: string, out: string): string[] => [goPath, "build", "-trimpath", "-o", out, file],
} as const;
