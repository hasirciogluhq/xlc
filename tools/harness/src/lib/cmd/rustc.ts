import { capture, type CapturedResult } from "../process";

export const rustc = {
  /** The rustc on PATH, or null. */
  find: (): string | null => Bun.which("rustc"),

  /** The command line `rustc -O FILE -o OUT`. */
  argv: (rustcPath: string, file: string, out: string): string[] => [rustcPath, "-O", "--edition=2021", file, "-o", out],

  /** `rustc -O FILE -o OUT`. */
  compile(rustcPath: string, file: string, out: string): Promise<CapturedResult> {
    return capture(rustc.argv(rustcPath, file, out));
  },
} as const;
