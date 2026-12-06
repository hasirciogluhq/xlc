// bench compare --record NAME: the results of a run, kept in bench/history/NAME with what made them.
import { cpus, totalmem } from "node:os";
import { $ } from "bun";
import { join } from "pathe";
import type { Xlc } from "../../../lib/cmd";
import { fail } from "../../../lib/errors";
import { exists, sha256File, write } from "../../../lib/fs";
import { host } from "../../../lib/host";
import { repo } from "../../../lib/paths";
import { pin } from "../../../toolchain/pin";

export interface RecordSettings {
  runs: number;
  warmup: number;
  buildRuns: number;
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

/** What made the results: the compilers, the tree, the machine and the settings. */
export async function recordMeta(
  name: string,
  note: string | undefined,
  xlc: Xlc,
  rustc: string | null,
  go: string | null,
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
      flags: "-O3",
    },
    std: { tag: pin.std.tag, commit: pin.std.commit },
    rustc: { version: rustc ? await firstLine([rustc, "--version"]) : "", flags: "-C opt-level=3 --edition=2021" },
    go: { version: go ? await firstLine([go, "version"]) : "", flags: "build -trimpath" },
    host: { os: await osName(), arch: host.arch(), cpu: await cpuName(), memoryBytes: totalmem() },
    settings: s,
  };
}

const recordDir = (name: string) => repo.path("bench", "history", name);

/** Fails on a record name that is not a plain folder name or that bench/history already holds. */
export async function checkRecordName(name: string): Promise<void> {
  if (!/^[A-Za-z0-9._-]+$/.test(name)) fail(`record name ${name}: letters, digits, '.', '_' and '-' only`);
  if (await exists(join(recordDir(name), "meta.json"))) fail(`bench/history/${name} exists; pick another name`);
}

/** Writes the files of bench/history/NAME. */
export async function writeRecord(name: string, files: Record<string, string>): Promise<string> {
  await checkRecordName(name);
  for (const [file, text] of Object.entries(files)) await write(join(recordDir(name), file), text);
  return `bench/history/${name}`;
}
