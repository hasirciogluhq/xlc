// bench compare --record NAME: the results of a run, kept in bench/history/NAME with what made them.
import { cpus, totalmem } from "node:os";
import { $ } from "bun";
import { join } from "pathe";
import { cc, MODE_FLAGS, type Xlc } from "../../../lib/cmd";
import { fail } from "../../../lib/errors";
import { exists, sha256File, write } from "../../../lib/fs";
import { host } from "../../../lib/host";
import { BUILD_THREADS } from "../../../lib/host/quiet";
import { repo } from "../../../lib/paths";
import { pin } from "../../../toolchain/pin";
import type { Tools } from "./measure";

export interface RecordSettings {
  runs: number;
  warmup: number;
  buildRuns: number;
  pyRuns: number;
}

/** The first line a command prints, or "" when it cannot run. */
async function firstLine(argv: string[]): Promise<string> {
  const r = await $`${argv}`.quiet().nothrow();
  return r.exitCode === 0 ? (r.stdout.toString().split("\n")[0] ?? "").trim() : "";
}

async function cpuName(): Promise<string> {
  if (process.platform === "darwin") return firstLine(["sysctl", "-n", "machdep.cpu.brand_string"]);
  return cpus()[0]?.model.trim() ?? "";
}

async function osName(): Promise<string> {
  if (process.platform === "darwin") return `macOS ${await firstLine(["sw_vers", "-productVersion"])}`;
  return `${process.platform} ${await firstLine(["uname", "-r"])}`;
}

/** The version and the release flags of each language's tool; "" for a language that did not run. */
export async function toolVersions(tools: Tools) {
  const version = async (tool: string | undefined, arg = "--version") => (tool ? firstLine([tool, arg]) : "");
  return {
    rustc: { version: await version(tools.rs), flags: "-C opt-level=3 --edition=2021" },
    go: { version: await version(tools.go, "version"), flags: "build -trimpath" },
    c: { version: await version(tools.c), flags: [...MODE_FLAGS.release.c, ...cc.flags].join(" ") },
    cpp: { version: await version(tools.cpp), flags: [...MODE_FLAGS.release.cpp, ...cc.cppFlags].join(" ") },
    python: { version: await version(tools.py), flags: "" },
  };
}

/** What made the results: the compilers, the tree, the machine and the settings. */
export async function recordMeta(
  name: string,
  note: string | undefined,
  xlc: Xlc,
  tools: Tools,
  s: RecordSettings,
) {
  const root = repo.path();
  const git = (args: string[]) => firstLine(["git", "-C", root, ...args]);
  const srcDirty = (await $`git -C ${root} status --porcelain -- src`.quiet().nothrow()).stdout.toString().trim() !== "";
  return {
    name,
    date: new Date().toISOString(),
    note: note ?? "",
    xlc: {
      version: await firstLine([xlc.path, "--version"]),
      sha256: await sha256File(xlc.path),
      // The checkout at the time of the record; xlc may have been built from another state.
      tree: {
        commit: await git(["rev-parse", "HEAD"]),
        describe: await git(["describe", "--tags", "--always"]),
        srcDirty,
      },
      flags: `-O3 -j ${BUILD_THREADS}`,
    },
    std: { tag: pin.std.tag, commit: pin.std.commit },
    ...(await toolVersions(tools)),
    host: { os: await osName(), arch: host.arch(), cpu: await cpuName(), memoryBytes: totalmem() },
    settings: s,
  };
}

/** Fails on a record name that is not a plain folder name or that the folder of the records already holds. */
export async function checkRecordName(history: string, name: string): Promise<void> {
  if (!/^[A-Za-z0-9._-]+$/.test(name)) fail(`record name ${name}: letters, digits, '.', '_' and '-' only`);
  if (await exists(join(history, name, "meta.json"))) fail(`${join(history, name)} exists; pick another name`);
}

/** Writes the files of the record NAME; its folder. */
export async function writeRecord(history: string, name: string, files: Record<string, string>): Promise<string> {
  await checkRecordName(history, name);
  for (const [file, text] of Object.entries(files)) await write(join(history, name, file), text);
  return join(history, name);
}
