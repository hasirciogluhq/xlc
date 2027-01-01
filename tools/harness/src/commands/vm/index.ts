import { defineCommand, groups } from "../../cli";
import { Stopwatch } from "../../lib/metrics";
import { log } from "../../lib/output";
import { runSuites, summaryLine, tally, VmSuite } from "../../testing";
import { splitOperands } from "../unit/action";

export const vm = defineCommand<{ here: boolean }>({
  name: "vm [xlc-and-patterns...]",
  summary: "the Windows drivers of test/e2e/driver, loaded in the virtual machine of `zwin` or in this Windows",
  group: groups.tests,
  options: (c) => c.option("--here", "load them in this Windows, which has test signing on", false),
  details:
    "No other command runs these. The machine has to run already (`zwin start --headless`) with test " +
    "signing on; a faulty driver stops its Windows with a bug check. The files are in C:/xlcdrv and " +
    "the services start with `xlcdrv_`; both are removed after each driver. `--here` is for a Windows that " +
    "may crash, such as a runner of GitHub, and needs its administrator. Operands as `e2e`.",
  examples: [
    { command: "vm build/xlc", what: "every driver at -O0, at -O3 and with control flow guard" },
    { command: "vm build/xlc device", what: "only the driver with a device" },
  ],
  async action({ args, opts, toolchain }) {
    const split = await splitOperands(args[0] as string[]);
    const xlc = await toolchain.compilerUnderTest(split.xlc);
    const clock = new Stopwatch();
    const runs = await runSuites([new VmSuite(xlc, opts.here)], { jobs: 1, patterns: split.patterns });
    await log.print(summaryLine("vm", runs, clock.ms, 1));
    return tally(runs).failed === 0 ? 0 : 1;
  },
});
