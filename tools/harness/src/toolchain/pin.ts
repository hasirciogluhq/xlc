import json from "../../toolchain.json";

/** tools/harness/toolchain.json: the released xlc and the stdlib the tree builds with. */
export interface Pin {
  xlc: {
    version: string;
    /** The base URL of the release downloads; a version's files are under `v<version>/`. */
    releases: string;
  };
  std: {
    repository: string;
    tag: string;
    commit: string;
  };
}

export const pin: Pin = json;
