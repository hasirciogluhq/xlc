// test/unit/**/*.test.xl: programs on std/testing, built with the stdlib and -DxlTestNoColor, run
// from the root; a program passes when it exits 0. They read std from its unit unless `source`. The
// comment `// flags: F1 F2` gives a program more flags; it reads std from its source, as a unit holds
// for one level only. With `wasm` they are built for wasm32-wasip1, std from its source, and run in
// Node with the root as `/`; a `// wasm32: no REASON` line skips a program.
import { readFile } from "node:fs/promises";
import { join, relative } from "pathe";
import type { Xlc } from "../../lib/cmd";
import { glob, mkdirs, remove, tempDir } from "../../lib/fs";
import { host } from "../../lib/host";
import { Stopwatch, step } from "../../lib/metrics";
import { repo } from "../../lib/paths";
import { capture } from "../../lib/process";
import type { Toolchain } from "../../toolchain";
import { parseFlags } from "../mir/directives";
import { failed, passed, skipped } from "../outcome";
import type { Outcome, Suite } from "../types";
import { WASM_TARGET, wasiArgv, wasmExclusion } from "../wasi";

const DEFINES = ["-DxlTestNoColor"];
/** Flags every test build gets when the compiler has them. */
const CHECKS = ["--verify-mir"];
const RUN_TIMEOUT_MS = 120_000;

export interface ProgramSuiteOptions {
  /** Compile std from its source instead of reading its unit. */
  source: boolean;
  /** Build for wasm32-wasip1 and run in Node; std comes from its source. */
  wasm?: boolean;
}

export class ProgramSuite implements Suite {
  readonly name = "programs";
  readonly #dir = repo.path("test", "unit");
  #flags: string[] = [];
  #unit: string[] = [];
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
    if (this.options.wasm) this.#flags.push("--target", WASM_TARGET);
    else if (!this.options.source) {
      this.#unit.push("--unit",`std=${await this.toolchain.stdUnit(this.xlc, { defines: DEFINES, extra })}`);
    }
  }

  async dispose(): Promise<void> {
    if (this.#work) await remove(this.#work);
  }

  idOf(file: string): string {
    return `unit/${relative(this.#dir, file).replace(/\.test\.xl$/, "")}`;
  }

  async run(file: string, index: number): Promise<Outcome> {
    const id = this.idOf(file);
    const wasm = this.options.wasm ?? false;
    const bin = join(this.#work, `t${index}${wasm ? ".wasm" : host.exe}`);
    const clock = new Stopwatch();
    const text = await readFile(file, "utf8");
    const excluded = wasm ? wasmExclusion(text) : undefined;
    if (excluded) return skipped(id, clock.ms, excluded);
    const own = parseFlags(text);
    const flags = own.length > 0 ? [...this.#flags, ...own] : [...this.#unit, ...this.#flags];
    const b = await step("build", () => this.xlc.compile(file, { flags, out: bin }));
    if (b.code !== 0) return failed(id, clock.ms, b.output, "build");
    const tmp = join(this.#work, `tmp${index}`);
    if (wasm) await mkdirs(tmp);
    const argv = wasm ? wasiArgv(repo.root, tmp, bin) : [bin];
    const r = await step("run", () => capture(argv, { cwd: repo.root, timeoutMs: RUN_TIMEOUT_MS, label: `${id} (run)` }));
    await remove(bin);
    if (wasm) await remove(tmp);
    return r.code === 0 ? passed(id, clock.ms) : failed(id, clock.ms, r.output, `exit ${r.code}`);
  }
}
