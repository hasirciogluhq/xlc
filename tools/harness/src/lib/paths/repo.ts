// The places of the repository the harness reads and writes. pathe keeps every path with forward
// slashes, which Windows also reads.
import { join, relative, resolve } from "pathe";
import { host } from "../host";

/** The root of the repository. */
export const root = resolve(import.meta.dir, "../../../../..");

export const repo = {
  root,
  /** A path of the tree, from its parts relative to the root. */
  path: (...parts: string[]) => join(root, ...parts),
  /** A path relative to the root, or the path itself when it lies outside. */
  short(p: string): string {
    const r = relative(root, p);
    return r.startsWith("..") ? p : r || ".";
  },
  /** build/: everything the tree builds. */
  build: (...parts: string[]) => join(root, "build", ...parts),
  /** build/harness: what the harness fetches and keeps. */
  cache: (...parts: string[]) => join(root, "build", "harness", ...parts),
  /** The compiler `harness build` writes by default. */
  builtXlc: () => join(root, "build", `xlc${host.exe}`),
} as const;
