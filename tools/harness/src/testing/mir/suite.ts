// test/unit/mir: programs whose MIR after a pass is checked, run as
// `xlc FILE --dump-mir=PASS --verify-mir [flags]` without the stdlib.
import { relative } from "pathe";
import type { Xlc } from "../../lib/cmd";
import { glob, readText } from "../../lib/fs";
import { Stopwatch, step } from "../../lib/metrics";
import { repo } from "../../lib/paths";
import { failed, passed } from "../outcome";
import type { Outcome, Suite } from "../types";
import { parseDirectives } from "./directives";
import { matchChecks } from "./matcher";

export class MirSuite implements Suite {
  readonly name = "mir";
  readonly #dir = repo.path("test", "unit", "mir");

  constructor(private readonly xlc: Xlc) {}

  discover(): Promise<string[]> {
    return glob(this.#dir, "**/*.xl");
  }

  idOf(file: string): string {
    return `unit/mir/${relative(this.#dir, file).replace(/\.xl$/, "")}`;
  }

  async run(file: string): Promise<Outcome> {
    const clock = new Stopwatch();
    const id = this.idOf(file);
    const { pass, flags, checks } = parseDirectives(await readText(file));
    const r = await step("dump", () => this.xlc.dumpMir(file, pass, ["--verify-mir", ...flags]));
    const problems = r.code === 0 ? await step("compare", async () => matchChecks(checks, r.output)) : [`  exit ${r.code}`];
    return problems.length > 0 ? failed(id, clock.ms, `${problems.join("\n")}\n${r.output}`) : passed(id, clock.ms);
  }
}
