export const python = {
  /** The python3 on PATH, or null. */
  find: (): string | null => Bun.which("python3"),
} as const;
