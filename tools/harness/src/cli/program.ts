// The root command: global options, the command list, the --time report.
import { Command, Option } from "commander";
import { recorder, Stopwatch, timeReport } from "../lib/metrics";
import { log, setColor } from "../lib/output";
import type { GlobalOptions } from "./context";
import type { CommandFactory } from "./define";
import { rootFooter } from "./help";

/**
 * Gives every command the error handling of the root: an error is thrown to runCli (no exit
 * inside commander), with a hint at the help. Other settings stay the command's own.
 */
function configureTree(command: Command): void {
  command.exitOverride().showSuggestionAfterError().showHelpAfterError("(see `harness help <command>`)");
  for (const sub of command.commands) configureTree(sub);
}

export function createProgram(commands: readonly CommandFactory[]): Command {
  const program = new Command("harness")
    .usage("[--time] [--verbose] <command> [arguments]")
    .description("Builds xlc and drives its tests: the build and test driver of this repository, for CI, agents and people.")
    .addOption(new Option("--time", "after the command, report the wall, CPU and memory of every process it ran"))
    .addOption(new Option("--verbose", "print every command line the harness runs"))
    .addOption(new Option("--no-color", "no colors"))
    .configureHelp({ showGlobalOptions: true })
    .addHelpText("after", rootFooter);

  for (const make of commands) program.addCommand(make());
  configureTree(program);

  let clock: Stopwatch | undefined;
  program.hook("preAction", () => {
    const g = program.opts<GlobalOptions>();
    setColor(g.color);
    log.setVerbose(g.verbose);
    if (g.time) clock = new Stopwatch();
  });
  program.hook("postAction", async () => {
    if (clock) await log.print(timeReport(recorder, clock.ms));
  });
  return program;
}
