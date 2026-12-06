/** A failure the harness reports as one line, `harness: MESSAGE`, and exits with `exitCode`. */
export class HarnessError extends Error {
  constructor(message: string, readonly exitCode = 2) {
    super(message);
    this.name = "HarnessError";
  }
}

/** Throws a HarnessError: for a state the harness cannot go on from. */
export function fail(message: string): never {
  throw new HarnessError(message);
}
