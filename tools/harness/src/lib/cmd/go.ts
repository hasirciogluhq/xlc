export const go = {
  /** The go tool on PATH, or null. */
  find: (): string | null => Bun.which("go"),

  /** The command line `go build -trimpath -o OUT FILE...`: Go's release build of one package. */
  argv: (goPath: string, files: string | readonly string[], out: string): string[] => [
    goPath,
    "build",
    "-trimpath",
    "-o",
    out,
    ...(typeof files === "string" ? [files] : files),
  ],
} as const;
