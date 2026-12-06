import { CommanderError } from "commander";
import { HarnessError } from "../lib/errors";
import { log } from "../lib/output";
import type { CommandFactory } from "./define";
import { createProgram } from "./program";

export { type Context, contextOf, type GlobalOptions } from "./context";
export { collect, type CommandFactory, defineCommand, defineGroup, positiveInt } from "./define";
export { type Example, groups } from "./help";

/** Runs the harness on the arguments; returns the exit status. */
export async function runCli(commands: readonly CommandFactory[], argv: readonly string[]): Promise<number> {
  const program = createProgram(commands);
  try {
    if (argv.length === 0) {
      program.outputHelp();
      return 2;
    }
    await program.parseAsync([...argv], { from: "user" });
    return Number(process.exitCode ?? 0);
  } catch (e) {
    // Help shown is 0; a usage error is 2, as for every other refusal of the harness.
    if (e instanceof CommanderError) return e.exitCode === 0 ? 0 : 2;
    if (e instanceof HarnessError) {
      log.error(e.message);
      return e.exitCode;
    }
    throw e;
  } finally {
    await log.flush();
  }
}
