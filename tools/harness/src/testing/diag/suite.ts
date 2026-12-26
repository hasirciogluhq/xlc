// test/unit/diag: programs the compiler must refuse or warn about, run as `xlc FILE --check`.
import { basename, relative } from "pathe";
import type { Xlc } from "../../lib/cmd";
import { glob, readText } from "../../lib/fs";
import { Stopwatch, step } from "../../lib/metrics";
import { repo } from "../../lib/paths";
import { parseFlags } from "../mir/directives";
import { failed, passed } from "../outcome";
import type { Outcome, Suite } from "../types";
import { parseExpectations } from "./expect";
import { parseReported } from "./reported";
import { judge } from "./verdict";

/** A check takes milliseconds; one that takes this long repeats work (lent_large_program.xl). */
const CHECK_TIMEOUT_MS = 60_000;

export class DiagSuite implements Suite {
  readonly name = "diag";
  readonly #dir = repo.path("test", "unit", "diag");

  constructor(private readonly xlc: Xlc) {}

  async discover(): Promise<string[]> {
    // A *_helper.xl is a module other programs import.
    return (await glob(this.#dir, "**/*.xl")).filter((f) => !f.endsWith("_helper.xl"));
  }

  idOf(file: string): string {
    return `unit/diag/${relative(this.#dir, file).replace(/\.xl$/, "")}`;
  }

  async run(file: string): Promise<Outcome> {
    const clock = new Stopwatch();
    const id = this.idOf(file);
    const text = await readText(file);
    const r = await step("check", () => this.xlc.check(file, parseFlags(text), { timeoutMs: CHECK_TIMEOUT_MS }));
    if (r.timedOut) return failed(id, clock.ms, r.output, `no end after ${CHECK_TIMEOUT_MS / 1000} s`);
    const want = parseExpectations(text);
    const problems = await step("compare", async () => judge(want, parseReported(basename(file), r.output), r.output));
    if (problems.length > 0) return failed(id, clock.ms, `${problems.join("\n")}\n${r.output}`);
    const status = want.error ? 1 : 0;
    if (r.code !== status) return failed(id, clock.ms, r.output, `exit ${r.code}, want ${status}`);
    return passed(id, clock.ms);
  }
}
