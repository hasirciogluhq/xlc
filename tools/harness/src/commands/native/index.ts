import { defineCommand, groups, positiveInt } from "../../cli";
import { host } from "../../lib/host";
import { Stopwatch } from "../../lib/metrics";
import { log } from "../../lib/output";
import { NativeSuite, runSuites, summaryLine, tally } from "../../testing";

interface NativeOptions {
  jobs: number;
  xlc?: string;
}

export const native = defineCommand<NativeOptions>({
  name: "native",
  summary: "the encoders against the system assembler (test/native, macOS)",
  group: groups.tests,
  details:
    "Each case assembles test/native/NAME.s with clang and compares the listed bytes, halfwords or " +
    "words with what NAME.xl prints, built with the stdlib by --xlc, else $XLC, else the released " +
    "xlc. Off macOS nothing runs; the arm64 encoder runs on Apple silicon only.",
  options: (c) =>
    c
      .option("-j, --jobs <n>", "cases at a time", positiveInt, host.cpus)
      .option("--xlc <file>", "the compiler that builds the programs"),
  async action({ opts, toolchain }) {
    const xlc = await toolchain.explicitOrReleased(opts.xlc);
    const clock = new Stopwatch();
    const runs = await runSuites([new NativeSuite(xlc, toolchain)], { jobs: opts.jobs, patterns: [] });
    if (runs.every((r) => r.outcomes.length === 0)) {
      await log.print("native: skip, needs macOS\n");
      return 0;
    }
    await log.print(summaryLine("native", runs, clock.ms, opts.jobs));
    return tally(runs).failed === 0 ? 0 : 1;
  },
});
