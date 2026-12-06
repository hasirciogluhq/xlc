import type { Command } from "commander";
import { type Toolchain, toolchain } from "../toolchain";

/** The options of the root command, valid before or after any command. */
export interface GlobalOptions {
  time: boolean;
  verbose: boolean;
  color: boolean;
}

/** What an action gets. */
export interface Context<Opts> {
  /** The options of the command. */
  opts: Opts;
  /** The declared arguments of the command, in order (a variadic one is an array). */
  args: unknown[];
  /** Every argument commander did not take as an option: operands and unknown flags, in order. */
  rest: string[];
  command: Command;
  toolchain: Toolchain;
}

export function contextOf<Opts>(command: Command): Context<Opts> {
  return {
    opts: command.opts<Opts & object>() as Opts,
    args: command.processedArgs,
    rest: command.args,
    command,
    toolchain,
  };
}
