import { join } from "pathe";
import { host } from "../host";
import { status } from "../process";

/** The tar of the system. Windows 10 and later ship bsdtar, which also reads zip archives. */
const tar = (): string => (host.windows ? join(Bun.env.SystemRoot ?? "C:/Windows", "System32", "tar.exe") : "tar");

/** Unpacks a .tar.gz or .zip archive into `dir`; the exit status. */
export function unpack(archive: string, dir: string): Promise<number> {
  return status([tar(), "-xf", archive, "-C", dir]);
}
