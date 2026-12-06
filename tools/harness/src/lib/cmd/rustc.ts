import { capture, type CapturedResult } from "../process";

export const rustc = {
  /** The rustc on PATH, or null. */
  find: (): string | null => Bun.which("rustc"),

  /** `rustc -O FILE -o OUT`. */
  compile(rustcPath: string, file: string, out: string): Promise<CapturedResult> {
    return capture([rustcPath, "-O", "--edition=2021", file, "-o", out]);
  },
} as const;
