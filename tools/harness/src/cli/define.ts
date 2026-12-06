// One way to declare a command: its help, its options, its action. The action returns the exit
// status of the command.
import { Command, InvalidArgumentError } from "commander";
import { type Context, contextOf } from "./context";
import { type Example, examples } from "./help";

export interface CommandSpec<Opts> {
  /** The name and arguments in commander syntax: `unit [xlc] [patterns...]`. */
  name: string;
  summary: string;
  /** The heading in `harness help` (cli/help.ts groups). */
  group: string;
  /** A paragraph below the usage; the help wraps it. */
  details?: string;
  /** Lines shown as they are after the options, such as a table. */
  notes?: readonly string[];
  examples?: readonly Example[];
  /** Pass every argument through unparsed (a shell script's own flags); --help still works. */
  raw?: boolean;
  /** Keep unknown flags in `rest` instead of failing. */
  allowUnknown?: boolean;
  options?(command: Command): void;
  action(ctx: Context<Opts>): Promise<number>;
}

/** Makes a command of a spec, for a parent to add. */
export type CommandFactory = () => Command;

export function defineCommand<Opts = Record<string, never>>(spec: CommandSpec<Opts>): CommandFactory {
  return () => {
    const command = new Command(spec.name.split(" ")[0]).summary(spec.summary).helpGroup(spec.group);
    for (const arg of spec.name.split(" ").slice(1)) command.argument(arg);
    command.description(spec.details ? `${spec.summary}\n\n${spec.details}` : spec.summary);
    if (spec.raw || spec.allowUnknown) command.allowUnknownOption().allowExcessArguments();
    spec.options?.(command);
    if (spec.notes) command.addHelpText("after", `\n${spec.notes.join("\n")}`);
    const help = examples(spec.examples ?? []);
    if (help) command.addHelpText("after", help);
    command.action(async (...params: unknown[]) => {
      const self = params.at(-1) as Command;
      const code = await spec.action(contextOf<Opts>(self));
      process.exitCode = Math.max(Number(process.exitCode ?? 0), code);
    });
    return command;
  };
}

/** A command of subcommands, such as `bench`. */
export function defineGroup(spec: { name: string; summary: string; group: string; commands: readonly CommandFactory[] }): CommandFactory {
  return () => {
    const command = new Command(spec.name).summary(spec.summary).description(spec.summary).helpGroup(spec.group);
    for (const make of spec.commands) command.addCommand(make());
    return command;
  };
}

/** Parses a positive integer option. */
export function positiveInt(value: string): number {
  const n = Number.parseInt(value, 10);
  if (!/^[0-9]+$/.test(value) || n < 1) throw new InvalidArgumentError("not a positive integer");
  return n;
}

/** Collects a repeated option into a list. */
export const collect = (value: string, list: string[] = []): string[] => [...list, value];
