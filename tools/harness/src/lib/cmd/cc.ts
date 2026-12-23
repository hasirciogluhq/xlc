/** The C and C++ compilers of the bench twins: clang when it is on PATH, else the system's. */
export const cc = {
  find: (): string | null => Bun.which("clang") ?? Bun.which("cc"),
  findCpp: (): string | null => Bun.which("clang++") ?? Bun.which("c++"),
  /** The language standard of the twins; the level comes from the build mode (modes.ts). */
  flags: ["-std=c17"],
  cppFlags: ["-std=c++20"],
} as const;
