// The machine the harness runs on, in the names of xlc's release archives.
import { fail } from "../errors";

export type HostOs = "darwin" | "linux" | "windows";
export type HostArch = "amd64" | "arm64";

const OS: Partial<Record<string, HostOs>> = { darwin: "darwin", linux: "linux", win32: "windows" };
const ARCH: Partial<Record<string, HostArch>> = { arm64: "arm64", x64: "amd64" };

export const host = {
  windows: process.platform === "win32",
  /** The suffix of an executable file. */
  exe: process.platform === "win32" ? ".exe" : "",
  cpus: navigator.hardwareConcurrency,

  os(): HostOs {
    return OS[process.platform] ?? fail(`no xlc release for the OS ${process.platform}`);
  },

  arch(): HostArch {
    return ARCH[process.arch] ?? fail(`no xlc release for the CPU ${process.arch}`);
  },
} as const;
