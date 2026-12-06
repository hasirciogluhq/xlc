// The output of the harness: results on stdout, in order; notes and commands on stderr.
import { style } from "./style";

const stdout = Bun.stdout.writer();

let verbose = false;

export const log = {
  setVerbose(on: boolean): void {
    verbose = on;
  },

  /** Writes to stdout; the text shows when the writer is flushed. */
  write(text: string): void {
    stdout.write(text);
  },

  async flush(): Promise<void> {
    await stdout.flush();
  },

  /** Writes to stdout at once. */
  async print(text: string): Promise<void> {
    stdout.write(text);
    await stdout.flush();
  },

  /** A note on stderr: `harness: TEXT`. */
  note(text: string): void {
    console.error(`${style().dim("harness:")} ${text}`);
  },

  error(text: string): void {
    console.error(`${style().red("harness:")} ${text}`);
  },

  /** A command about to run, with --verbose. */
  command(argv: readonly string[], cwd?: string): void {
    if (!verbose) return;
    const line = argv.map((a) => (/[\s"'$]/.test(a) ? JSON.stringify(a) : a)).join(" ");
    console.error(style().dim(`$ ${line}${cwd ? `   (in ${cwd})` : ""}`));
  },
} as const;
