// test/unit/**/*.test.xl: programs on std/testing, built with the stdlib and -DxlTestNoColor, run
// from the root; a program passes when it exits 0. They read std from its unit unless `source`.
import { join, relative } from "pathe";
import type { Xlc } from "../../lib/cmd";
import { glob, remove, tempDir } from "../../lib/fs";
import { host } from "../../lib/host";
import { Stopwatch } from "../../lib/metrics";
import { repo } from "../../lib/paths";
import { capture } from "../../lib/process";
import type { Toolchain } from "../../toolchain";
import { failed, passed, phases } from "../outcome";
import type { Outcome, Suite } from "../types";

const DEFINES = ["-DxlTestNoColor"];
/** Flags every test build gets when the compiler has them. */
const CHECKS = ["--verify-mir"];
const RUN_TIMEOUT_MS = 120_000;

export interface ProgramSuiteOptions {
  /** Compile std from its source instead of reading its unit. */
  source: boolean;
}

export class ProgramSuite implements Suite {
  readonly name = "programs";
  readonly #dir = repo.path("test", "unit");
  #flags: string[] = [];
  #work = "";

  constructor(
    private readonly xlc: Xlc,
    private readonly toolchain: Toolchain,
    private readonly options: ProgramSuiteOptions,
  ) {}

  discover(): Promise<string[]> {
    return glob(this.#dir, "**/*.test.xl");
  }

  async prepare(): Promise<void> {
    const extra = await this.xlc.supported(CHECKS);
    const [std, work] = await Promise.all([this.toolchain.stdFlags(), tempDir("unit")]);
    this.#work = work;
    this.#flags = [...std, ...DEFINES, ...extra];
    if (!this.options.source) {
      this.#flags.unshift("--unit", `std=${await this.toolchain.stdUnit(this.xlc, { defines: DEFINES, extra })}`);
    }
  }

  async dispose(): Promise<void> {
    if (this.#work) await remove(this.#work);
  }

  async run(file: string, index: number): Promise<Outcome> {
    const id = `unit/${relative(this.#dir, file).replace(/\.test\.xl$/, "")}`;
    const bin = join(this.#work, `t${index}${host.exe}`);
    const clock = new Stopwatch();
    const b = await this.xlc.compile(file, { flags: this.#flags, out: bin });
    const buildMs = clock.ms;
    if (b.code !== 0) return failed(id, buildMs, b.output, "build");
    const r = await capture([bin], { cwd: repo.root, timeoutMs: RUN_TIMEOUT_MS, label: `${id} (run)` });
    await remove(bin);
    const note = phases(buildMs, clock.ms - buildMs);
    return r.code === 0 ? passed(id, clock.ms, note) : failed(id, clock.ms, r.output, `exit ${r.code} ${note}`);
  }
}
