import { normalize, resolve } from "pathe";
import { host } from "../host";

/**
 * A path as given on the command line or in the environment, made absolute. On Windows a Git
 * Bash path `/c/x` is `C:/x`.
 */
export function hostPath(p: string): string {
  if (host.windows) {
    const m = /^\/([a-zA-Z])(\/.*)?$/.exec(p);
    if (m) p = `${m[1]!.toUpperCase()}:${m[2] ?? "/"}`;
  }
  return normalize(resolve(p));
}
