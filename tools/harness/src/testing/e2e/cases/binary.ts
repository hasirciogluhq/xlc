// The binary: it starts and reports XLC_VERSION (src/session/session.xl), and links only against
// the OS itself. A release is copied to machines that have none of the build machine's packages
// (a Homebrew `libz3.dylib` that is missing there makes `xlc --version` abort with a dyld error).
import { readText } from "../../../lib/fs";
import { step } from "../../../lib/metrics";
import { repo } from "../../../lib/paths";
import { bad, type E2eCase, ok, single } from "../check";
import { type E2eEnv, exec } from "../env";

const version = single("version", async (env) => {
  const source = await readText(repo.path("src", "session", "session.xl"));
  const declared = /^export const XLC_VERSION: str = "(.*)"$/m.exec(source)?.[1] ?? "";
  const r = await exec("run", [env.xlc.path, "--version"]);
  const reported = r.output.replace(/\n+$/, "");
  return reported === declared ? ok() : bad(`reports '${reported}', src/session/session.xl declares '${declared}'`);
});

/** The dynamic libraries the binary needs; none when the platform tool is missing. */
async function neededLibraries(env: E2eEnv): Promise<string[]> {
  const bin = env.xlc.path;
  const lines = (text: string) => text.replace(/\r/g, "").split("\n");
  switch (env.os) {
    case "macos": {
      if (!env.has("otool")) return [];
      const r = await exec("inspect", ["otool", "-L", bin]);
      return lines(r.stdout).slice(1).map((l) => l.trim().split(/\s+/)[0] ?? "").filter(Boolean);
    }
    case "linux": {
      if (!env.has("readelf")) return [];
      const r = await exec("inspect", ["readelf", "-d", bin]);
      return lines(r.stdout).flatMap((l) => {
        const m = /\(NEEDED\).*\[(.*)\]/.exec(l);
        return m ? [m[1]!] : [];
      });
    }
    case "windows": {
      if (!env.has("dumpbin")) return [];
      const r = await exec("inspect", ["dumpbin", "/dependents", bin]);
      return lines(r.stdout).filter((l) => /\.dll$/.test(l)).map((l) => l.trim().split(/\s+/)[0] ?? "");
    }
  }
}

const WINDOWS_SYSTEM = [
  /^kernel32\.dll$/i,
  /^advapi32\.dll$/i,
  /^shell32\.dll$/i,
  /^ole32\.dll$/i,
  /^ws2_32\.dll$/i,
  /^version\.dll$/i,
  /^ntdll\.dll$/i,
  /^ucrtbase\.dll$/i,
  /^api-ms-win-/i,
  /^vcruntime140.*\.dll$/i,
  /^msvcp140.*\.dll$/i,
];

/** What the OS itself provides. Anything else is a package of the build machine. */
function systemLibrary(env: E2eEnv, lib: string): boolean {
  switch (env.os) {
    case "macos":
      return lib.startsWith("/usr/lib/") || lib.startsWith("/System/");
    case "linux":
      // zlib is part of every distribution's base system.
      return /^(libc|libm|libdl|libpthread|librt|libutil|libz)\.so\./.test(lib) || lib.startsWith("ld-linux-");
    case "windows":
      return WINDOWS_SYSTEM.some((re) => re.test(lib));
  }
}

const systemOnly = single("links-only-system-libraries", async (env) => {
  const needed = await neededLibraries(env);
  const foreign = await step("compare", async () => needed.filter((l) => !systemLibrary(env, l)));
  return foreign.length === 0 ? ok() : bad(`needs ${foreign.join(" ")}`);
});

export const binaryCases = (): E2eCase[] => [version, systemOnly];
