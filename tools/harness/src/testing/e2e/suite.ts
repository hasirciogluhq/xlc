// test/e2e: the compiler binary itself on the host it runs on, everything that depends on the
// operating system, the CPU or a real toolchain:
//   1. the binary starts, reports XLC_VERSION, and links only against the OS (cases/binary.ts);
//   2. it builds, links and runs native programs with no stdlib (programs, units, incremental,
//      host, macos), and a debugger reads their debug information (debug);
//   3. it writes an object file for every target, and links and reads back PE, ELF and Mach-O
//      programs and libraries of every target, running them where the host can: natively, under
//      Rosetta, under WOW64, or in Docker containers (objects, windows, shared, linux-docker), and
//      kernels in QEMU (bare), WebAssembly in Node (wasm); Windows drivers are read back (drivers);
//   4. `-o -` streams every output to stdout; 5. `--dump-layout` prints the layouts (objects).
// `VmSuite` is the other set of cases: the drivers loaded in a Windows, only when asked for.
// Each named check prints one line, `ok   [e2e/NAME]`, `FAIL [e2e/NAME] WHY` or
// `skip [e2e/NAME] WHY`. Cases run in parallel; a sequence that must keep its order is one case.
import type { Xlc } from "../../lib/cmd";
import { remove, tempDir } from "../../lib/fs";
import { log } from "../../lib/output";
import type { Outcome, Suite } from "../types";
import { bareCases } from "./cases/bare";
import { binaryCases } from "./cases/binary";
import { debugCases } from "./cases/debug";
import { driverCases, vmCases } from "./cases/drivers";
import { cAbiCases, headerCases, linuxCrtCases, stdArgsCases } from "./cases/host";
import { incrementalCases } from "./cases/incremental";
import { dockerCAbiCases, dockerNeeded, dockerProbeCases, dockerProgramCases, dockerSharedCases } from "./cases/linux-docker";
import { macCases, macDylibCases } from "./cases/macos";
import { objectCases, outputCases } from "./cases/objects";
import { pathCases } from "./cases/paths";
import { programCases } from "./cases/programs";
import { readyCases } from "./cases/ready";
import { serveCases } from "./cases/serve";
import { serveActionCases } from "./cases/serve-actions";
import { serveExtractCases } from "./cases/serve-extract";
import { serveReferenceCases } from "./cases/serve-references";
import { serveInsightCases } from "./cases/serve-insight";
import { serveImportCases } from "./cases/serve-imports";
import { hostSharedCases } from "./cases/shared";
import { unitCases } from "./cases/units";
import { linkExeCases } from "./cases/link-exe";
import { wasmCases } from "./cases/wasm";
import { windowsCases, windowsSharedCases, winSyscallCases } from "./cases/windows";
import type { E2eCase } from "./check";
import { E2eEnv } from "./env";

/** Every case of this host, in the order of the sections above. */
async function plan(env: E2eEnv): Promise<E2eCase[]> {
  await env.findWinArm();
  const docker = await dockerNeeded(env);
  return [
    ...binaryCases(),
    ...programCases(env.os === "windows"),
    ...unitCases(),
    ...incrementalCases(),
    ...pathCases(),
    ...readyCases(),
    ...serveCases(),
    ...serveActionCases(),
    ...serveExtractCases(),
    ...serveReferenceCases(),
    ...serveInsightCases(),
    ...serveImportCases(),
    ...stdArgsCases(),
    ...macCases(env),
    ...linuxCrtCases(env),
    ...debugCases(env),
    ...cAbiCases(env),
    ...(docker ? dockerProbeCases() : []),
    ...(await dockerCAbiCases(env)),
    ...headerCases(env),
    ...objectCases(env),
    ...windowsCases(env),
    ...linkExeCases(env),
    ...winSyscallCases(),
    ...driverCases(env),
    ...bareCases(),
    ...wasmCases(),
    ...hostSharedCases(env),
    ...macDylibCases(env),
    ...(await dockerSharedCases(env)),
    ...windowsSharedCases(env),
    ...(await dockerProgramCases(env)),
    ...outputCases(),
  ];
}

export class E2eSuite implements Suite {
  readonly name: string = "e2e";
  readonly #env: E2eEnv;
  #cases = new Map<string, E2eCase>();

  constructor(xlc: Xlc, std: string | undefined) {
    this.#env = new E2eEnv(xlc, std);
  }

  protected plan(env: E2eEnv): Promise<E2eCase[]> {
    return plan(env);
  }

  async discover(): Promise<string[]> {
    const cases = await this.plan(this.#env);
    this.#cases = new Map(cases.map((c) => [c.key, c]));
    if (this.#cases.size !== cases.length) {
      const twice = cases.map((c) => c.key).filter((key, i, keys) => keys.indexOf(key) !== i);
      throw new Error(`e2e: two cases of one key: ${twice.join(", ")}`);
    }
    return cases.map((c) => c.key);
  }

  label(key: string): string {
    return key;
  }

  async prepare(): Promise<void> {
    this.#env.work = await tempDir("e2e");
  }

  /** A work directory left behind is not a failed test: it is in build/harness/tmp. */
  async dispose(): Promise<void> {
    if (!this.#env.work) return;
    try {
      await remove(this.#env.work);
    } catch (e) {
      log.note(`cannot remove ${this.#env.work}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  run(key: string): Promise<Outcome[]> {
    return this.#cases.get(key)!.run(this.#env);
  }
}

/** The drivers of test/e2e/driver in a real Windows (cases/drivers.ts). A faulty driver stops that Windows. */
export class VmSuite extends E2eSuite {
  override readonly name = "vm";

  constructor(
    xlc: Xlc,
    /** This machine loads them, not the virtual one. */
    readonly here: boolean,
  ) {
    super(xlc, undefined);
  }

  protected override plan(env: E2eEnv): Promise<E2eCase[]> {
    return vmCases(env, this.here);
  }
}
