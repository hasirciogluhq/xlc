// What every e2e case reads: the compiler, the host, the tools on PATH, the work directory, and
// Docker. Facts that cost a process are found once and kept.
import { stat } from "node:fs/promises";
import { basename, join } from "pathe";
import type { Xlc } from "../../lib/cmd";
import { mkdirs } from "../../lib/fs";
import { step } from "../../lib/metrics";
import { repo } from "../../lib/paths";
import { Locks } from "../../lib/pool";
import { capture, type CapturedResult, type SpawnOptions } from "../../lib/process";

export type E2eOs = "macos" | "linux" | "windows";

/** A program run longer than this is killed: it hangs. */
const RUN_TIMEOUT_MS = 120_000;

/** Runs a command as the step `name` of the case; its output kept. */
export function exec(name: string, argv: readonly string[], opts: SpawnOptions = {}): Promise<CapturedResult> {
  return step(name, () => capture(argv, opts));
}

/** Runs a program the case built: the step `run`, with a timeout. */
export function runProgram(argv: readonly string[], opts: SpawnOptions = {}): Promise<CapturedResult> {
  // `arch -x86_64 BIN`: the program is the last path.
  const program = [...argv].reverse().find((a) => a.includes("/")) ?? argv[0] ?? "?";
  return exec("run", argv, { timeoutMs: RUN_TIMEOUT_MS, label: `${basename(program)} (run)`, ...opts });
}

export async function isDir(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

export class E2eEnv {
  readonly os: E2eOs;
  readonly exe: string;
  /** test/e2e: the programs. */
  readonly here = repo.path("test", "e2e");
  /** The directory the cases write into; each case makes its own below it. */
  work = "";
  /** Windows on Arm: the machine's own CPU, not the one Bun may be emulated as. */
  winArm = false;
  /** Apple silicon: x86-64 programs run under Rosetta. */
  readonly macArm = process.platform === "darwin" && process.arch === "arm64";
  readonly #which = new Map<string, boolean>();
  readonly #once = new Map<string, Promise<unknown>>();
  readonly locks = new Locks();

  constructor(
    readonly xlc: Xlc,
    /** The stdlib import root, if there is one. */
    readonly std: string | undefined,
  ) {
    this.os = process.platform === "darwin" ? "macos" : process.platform === "win32" ? "windows" : "linux";
    this.exe = this.os === "windows" ? ".exe" : "";
  }

  /** A file of test/e2e. */
  src(...parts: string[]): string {
    return join(this.here, ...parts);
  }

  /** A new directory of the work directory. */
  async dir(name: string): Promise<string> {
    const d = join(this.work, name);
    await mkdirs(d);
    return d;
  }

  /** Whether a program is on PATH. */
  has(tool: string): boolean {
    let yes = this.#which.get(tool);
    if (yes === undefined) {
      yes = Bun.which(tool) !== null;
      this.#which.set(tool, yes);
    }
    return yes;
  }

  hasAll(...tools: string[]): boolean {
    return tools.every((t) => this.has(t));
  }

  /** `task` run once for `key`; every caller gets its result. */
  once<T>(key: string, task: () => Promise<T>): Promise<T> {
    let p = this.#once.get(key) as Promise<T> | undefined;
    if (!p) {
      p = task();
      this.#once.set(key, p);
    }
    return p;
  }

  /** `xlc ARGS` as the step `build`. */
  build(args: readonly string[], opts: SpawnOptions = {}): Promise<CapturedResult> {
    return exec("build", [this.xlc.path, ...args], opts);
  }

  /** Docker is on PATH and its daemon answers. */
  dockerUsable(): Promise<boolean> {
    if (!this.has("docker")) return Promise.resolve(false);
    return this.once("docker info", async () => (await exec("docker", ["docker", "info"])).code === 0);
  }

  /**
   * `docker run --rm --platform P ARGS...` as the step `name`, where ARGS holds `image` and the
   * command. A tag holds one platform at a time, and two pulls of one tag for different platforms
   * at once leave it on either one (then the other run fails with exit 125, "platform does not
   * match"). So the runs of one image wait for each other, and the platform is pulled first when
   * the tag holds another.
   */
  dockerImageRun(name: string, platform: string, image: string, args: readonly string[], opts: SpawnOptions = {}): Promise<CapturedResult> {
    const want = platform.replace(/^linux\//, "").split("/")[0]!;
    return this.locks.with(`image ${image}`, async () => {
      const have = await exec("docker", ["docker", "image", "inspect", "-f", "{{.Architecture}}", image]);
      if (have.code !== 0 || have.stdout.trim() !== want) await exec("docker", ["docker", "pull", "-q", "--platform", platform, image]);
      return exec(name, ["docker", "run", "--rm", "--platform", platform, ...args], opts);
    });
  }

  /**
   * Whether Docker runs containers of `platform` (linux/arm64, ...) here, natively or through an
   * emulator. The probe runs busybox, under the lock of that image.
   */
  dockerRuns(platform: string): Promise<boolean> {
    return this.once(`docker ${platform}`, async () =>
      (await this.dockerImageRun("docker", platform, "busybox", ["busybox", "true"])).code === 0,
    );
  }

  /** The machine is Windows on Arm: process.arch, else the registry, which emulation does not change. */
  async findWinArm(): Promise<void> {
    if (this.os !== "windows") return;
    if (process.arch === "arm64") {
      this.winArm = true;
      return;
    }
    const key = "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment";
    const r = await capture(["reg", "query", key, "/v", "PROCESSOR_ARCHITECTURE"], { label: "reg query" });
    this.winArm = r.code === 0 && r.stdout.includes("ARM64");
  }
}
