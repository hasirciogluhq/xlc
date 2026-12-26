// The proofs of the compiler's own code: `--verify` on src/main.xl by the compiler under test. It proves the `@proof`
// functions and the functions with an `ensures` in src, and exits 0 when each of them holds.
import type { Xlc } from "../../lib/cmd";
import { Stopwatch } from "../../lib/metrics";
import { repo } from "../../lib/paths";
import type { Toolchain } from "../../toolchain";
import { failed, passed } from "../outcome";
import type { Outcome, Suite } from "../types";

const ID = "unit/proofs";
const TIMEOUT_MS = 300_000;

export class ProofSuite implements Suite {
  readonly name = "proofs";

  constructor(
    private readonly xlc: Xlc,
    private readonly toolchain: Toolchain,
  ) {}

  async discover(): Promise<string[]> {
    return [repo.path("src", "main.xl")];
  }

  idOf(): string {
    return ID;
  }

  async run(file: string): Promise<Outcome> {
    const clock = new Stopwatch();
    const r = await this.xlc.verify(file, await this.toolchain.stdFlags(), { timeoutMs: TIMEOUT_MS });
    if (r.code !== 0) return failed(ID, clock.ms, r.output, `exit ${r.code}`);
    // Without a proof in the program nothing was checked.
    const count = /(\d+) of \1 proved/.exec(r.output);
    if (count === null || count[1] === "0") return failed(ID, clock.ms, r.output, "no proofs ran");
    return passed(ID, clock.ms, count[0]);
  }
}
