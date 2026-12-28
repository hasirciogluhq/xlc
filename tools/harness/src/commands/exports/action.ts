import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "pathe";
import { HarnessError } from "../../lib/errors";
import { host } from "../../lib/host";
import { log } from "../../lib/output";
import { hostPath, repo } from "../../lib/paths";
import { readExports } from "../../lib/pe/exports";
import { Image } from "../../lib/pe/image";
import { entries, fileOf, LIBRARIES, line, source } from "./tables";

/** Where the DLLs of this Windows lie: its own ones, and on x64 those of i686. */
const placesOf = (dll: string, kernel: boolean, dir: string): string[] => {
  const root = process.env.SystemRoot ?? "C:\\Windows";
  if (kernel) return [join(root, "System32", dir, dll)];
  // On arm64 the i686 DLLs are left out: those of the x64 system have the same names.
  return process.arch === "arm64" ? [join(root, "System32", dir, dll)] : [join(root, "System32", dir, dll), join(root, "SysWOW64", dir, dll)];
};

export async function exportsAction(action: string, files: readonly string[]): Promise<number> {
  if (action === "read" && files.length === 1) return read(hostPath(files[0]!));
  if (action === "write") return write(files.map(hostPath));
  throw new HarnessError("exports takes `read OUT` or `write IN...`");
}

async function read(out: string): Promise<number> {
  if (host.os() !== "windows") throw new HarnessError("the system DLLs are on Windows only");
  let text = "";
  for (const { dll, kernel, dir } of LIBRARIES) {
    for (const path of placesOf(dll, kernel ?? false, dir ?? "")) {
      const image = new Image(await readFile(path));
      const names = readExports(image);
      for (const e of names) text += line(dll, image.arch, e.name, e.data);
      await log.print(`${path}: ${image.arch}, ${names.length} names\n`);
    }
  }
  await writeFile(out, text);
  return 0;
}

async function write(files: readonly string[]): Promise<number> {
  const text = (await Promise.all(files.map((f) => readFile(f, "utf8")))).join("");
  const dir = join(repo.root, "src/link/dlls");
  await mkdir(dir, { recursive: true });
  for (const [dll, list] of entries(text)) {
    await writeFile(join(dir, `${fileOf(dll)}.xl`), source(dll, list));
    await log.print(`${dll}: ${list.length} names\n`);
  }
  return 0;
}
