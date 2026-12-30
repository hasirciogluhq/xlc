import { collect, defineCommand, groups, positiveInt } from "../../cli";
import { host } from "../../lib/host";
import { unit as action, type UnitOptions } from "./action";
import { SUITE_NAMES } from "./suites";

export const unit = defineCommand<UnitOptions>({
  name: "unit [xlc-and-patterns...]",
  summary: "the unit tests (src, test/unit) of a compiler",
  group: groups.tests,
  details:
    "The compiler is the first operand that is a file, else --xlc, else $XLC, else build/xlc. " +
    "The other operands are patterns: a program runs when its path holds one. Each suite runs " +
    "`jobs` programs at a time; each prints a start line, its steps and one `ok` or `FAIL` line when it ends. " +
    "The test programs read the stdlib from its unit (written once per compiler) unless --source " +
    "is given; --verify-mir is passed when the compiler has it. --target wasm32-wasip1 runs only the " +
    "programs, built as WebAssembly with std from its source (HARNESS_STD, for a stdlib with sys/wasi) " +
    "and run by Node, 4 at a time unless -j is given; a `// wasm32: no REASON` line skips a program.",
  notes: [
    "Suites:",
    "  source    the `@test` functions in src, built from src/main.xl with --test",
    "  proofs    the `@proof` functions in src and those with an `ensures`, by --verify on src/main.xl",
    "  mir       test/unit/mir: the MIR after a pass (`// pass:`), FileCheck-style `// check:` lines",
    "  diag      test/unit/diag: programs xlc must refuse or warn about (`// expect:` comments)",
    "  programs  test/unit/**/*.test.xl: programs on std/testing, built with the stdlib and run",
  ],
  examples: [
    { command: "unit", what: "every suite with build/xlc" },
    { command: "unit build/xlc diag/borrow", what: "the diag programs whose path holds diag/borrow" },
    { command: "unit --suite programs --slowest 5", what: "only the test programs; the 5 slowest after" },
    { command: "--time unit -j 4", what: "4 at a time, then the CPU and memory of every process" },
    { command: "unit --target wasm32-wasip1 build/xlc", what: "the test programs as WebAssembly in Node" },
  ],
  options: (c) =>
    c
      .option("-j, --jobs <n>", "programs at a time", positiveInt, host.cpus)
      .option("--xlc <file>", "the compiler under test")
      .option("--source", "compile std from its source for every test program, not its unit")
      .option("--suite <name>", `run only this suite (${SUITE_NAMES.join(", ")}); repeat it for more`, collect)
      .option("--slowest [n]", "after the run, the n slowest programs (default 10)", positiveInt)
      .option("--target <triple>", "run the test programs as wasm32-wasip1 in Node"),
  action,
});
