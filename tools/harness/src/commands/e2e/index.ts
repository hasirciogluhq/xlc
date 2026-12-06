import { defineCommand, groups, positiveInt } from "../../cli";
import { host } from "../../lib/host";
import { e2e as action, type E2eOptions } from "./action";

export const e2e = defineCommand<E2eOptions>({
  name: "e2e [xlc-and-patterns...]",
  summary: "the e2e tests (test/e2e): programs built, linked and run on the host",
  group: groups.tests,
  details:
    "The compiler is the first operand that is a file, else $XLC, else build/xlc. The other " +
    "operands are patterns: a case runs when its name holds one. Cases run `jobs` at a time; each " +
    "check prints one `ok`, `FAIL` or `skip` line. Programs of other OSes and CPUs are linked and " +
    "read back everywhere, and run where the host can: under Rosetta, WOW64 or in Docker.",
  examples: [
    { command: "e2e build/xlc", what: "the e2e tests of build/xlc" },
    { command: "e2e build/xlc windows", what: "only the cases whose name holds `windows`" },
  ],
  options: (c) =>
    c
      .option("-j, --jobs <n>", "cases at a time", positiveInt, host.cpus)
      .option("--slowest [n]", "after the run, the n slowest checks (default 10)", positiveInt),
  action,
});
