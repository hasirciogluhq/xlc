import json from "../../toolchain.json";

/**
 * The released xlc and the stdlib the tree builds with: tools/harness/toolchain.json, each field
 * replaced by its environment variable when that is set and not empty (`overrides`).
 */
export interface Pin {
  xlc: {
    /** A release version, or `latest`: the newest published release (release.ts). */
    version: string;
    /** The git repository whose `v*` tags name the releases. */
    repository: string;
    /** The base URL of the release downloads; a version's files are under `v<version>/`. */
    releases: string;
  };
  std: {
    repository: string;
    tag: string;
    /** Empty when HARNESS_STD_TAG is set without HARNESS_STD_COMMIT: the stdlib refuses that. */
    commit: string;
  };
  /** The environment variables that replaced a field of toolchain.json. */
  overrides: string[];
}

/** The xlc version that stands for the newest published release. */
export const LATEST = "latest";

/** The environment variables that replace the fields of toolchain.json. */
export const pinEnv = {
  xlcVersion: "HARNESS_XLC_VERSION",
  xlcRepository: "HARNESS_XLC_REPOSITORY",
  xlcReleases: "HARNESS_XLC_RELEASES",
  stdRepository: "HARNESS_STD_REPOSITORY",
  stdTag: "HARNESS_STD_TAG",
  stdCommit: "HARNESS_STD_COMMIT",
} as const;

function readPin(): Pin {
  const overrides: string[] = [];
  const from = (name: string, file: string): string => {
    const value = Bun.env[name];
    if (!value) return file;
    overrides.push(name);
    return value;
  };
  // The pinned commit belongs to the pinned tag: another tag keeps no commit from the file.
  const tagged = !!Bun.env[pinEnv.stdTag];
  return {
    xlc: {
      version: from(pinEnv.xlcVersion, json.xlc.version).replace(/^v/, ""),
      repository: from(pinEnv.xlcRepository, json.xlc.repository),
      releases: from(pinEnv.xlcReleases, json.xlc.releases),
    },
    std: {
      repository: from(pinEnv.stdRepository, json.std.repository),
      tag: from(pinEnv.stdTag, json.std.tag),
      commit: from(pinEnv.stdCommit, tagged ? "" : json.std.commit),
    },
    overrides,
  };
}

export const pin: Pin = readPin();
