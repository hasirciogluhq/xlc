// The output of the harness: results on stdout; notes, errors and commands on stderr. Every line
// starts with the clock (clock.ts), once: a line that already has a stamp, such as one of a
// harness run by this one, keeps its own. `raw` prints a value for scripts with no stamp.
import { STAMPED, stamp } from "./clock";
import { style } from "./style";

const stdout = Bun.stdout.writer();

let verbose = false;

/** The text of a line without its color codes. */
const plain = (line: string): string => line.replace(/\u001b\[[0-9;]*m/g, "");

/** Adds the stamp to every line of a stream that starts in `text`; remembers a cut line. */
class Stamper {
  #atLineStart = true;

  apply(text: string): string {
    if (text === "") return text;
    const lines = text.split("\n");
    const last = lines.length - 1;
    let out = "";
    for (let i = 0; i <= last; i++) {
      const line = lines[i]!;
      // After the last newline nothing is left: the next text starts a line.
      if (i === last && line === "") break;
      const fresh = i > 0 || this.#atLineStart;
      out += fresh && !STAMPED.test(plain(line)) ? `${style().dim(stamp())} ${line}` : line;
      if (i < last) out += "\n";
    }
    this.#atLineStart = text.endsWith("\n");
    return out;
  }
}

const outStamper = new Stamper();
const errStamper = new Stamper();

const toStderr = (text: string): void => {
  process.stderr.write(errStamper.apply(text));
};

export const log = {
  setVerbose(on: boolean): void {
    verbose = on;
  },

  /** Writes to stdout and starts the flush, so the line shows at the time of its stamp. */
  write(text: string): void {
    stdout.write(outStamper.apply(text));
    void stdout.flush();
  },

  async flush(): Promise<void> {
    await stdout.flush();
  },

  /** Writes to stdout at once. */
  async print(text: string): Promise<void> {
    log.write(text);
    await stdout.flush();
  },

  /** A value for a script, such as a path: stdout at once, no stamp. */
  async raw(text: string): Promise<void> {
    stdout.write(text);
    await stdout.flush();
  },

  /** Text of another process for stderr, stamped line by line. */
  stderr(text: string): void {
    toStderr(text);
  },

  /** A note on stderr: `harness: TEXT`. */
  note(text: string): void {
    toStderr(`${style().dim("harness:")} ${text}\n`);
  },

  error(text: string): void {
    toStderr(`${style().red("harness:")} ${text}\n`);
  },

  /** A command about to run, with --verbose. */
  command(argv: readonly string[], cwd?: string): void {
    if (!verbose) return;
    const line = argv.map((a) => (/[\s"'$]/.test(a) ? JSON.stringify(a) : a)).join(" ");
    toStderr(`${style().dim(`$ ${line}${cwd ? `   (in ${cwd})` : ""}`)}\n`);
  },
} as const;
