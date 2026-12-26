// The `@test` functions of the compiler: src/main.xl built with `--test` by the compiler under test, then run. The
// test program prints a line per function and exits 0 when all of them pass.
import { join } from "pathe";
import type { Xlc } from "../../lib/cmd";
import { remove, tempDir } from "../../lib/fs";
import { host } from "../../lib/host";
import { Stopwatch, step } from "../../lib/metrics";
import { repo } from "../../lib/paths";
import { capture } from "../../lib/process";
import type { Toolchain } from "../../toolchain";
import { failed, passed } from "../outcome";
import type { Outcome, Suite } from "../types";

const ID = "unit/source";
const RUN_TIMEOUT_MS = 120_000;

export class SourceSuite implements Suite {
  readonly name = "source";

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
    const work = await tempDir("source");
    try {
      const bin = join(work, `tests${host.exe}`);
      const flags = [...(await this.toolchain.stdFlags()), "-DxlTestNoColor", "--test"];
      const b = await step("build", () => this.xlc.compile(file, { flags, out: bin }));
      if (b.code !== 0) return failed(ID, clock.ms, b.output, "build");
      const r = await step("run", () => capture([bin], { cwd: repo.root, timeoutMs: RUN_TIMEOUT_MS, label: `${ID} (run)` }));
      if (r.code !== 0) return failed(ID, clock.ms, r.output, `exit ${r.code}`);
      return passed(ID, clock.ms, /\d+ passed/.exec(r.output)?.[0]);
    } finally {
      await remove(work);
    }
  }
}
