// Files, through Bun.file and Bun.write.

export const exists = (path: string): Promise<boolean> => Bun.file(path).exists();

export const readText = (path: string): Promise<string> => Bun.file(path).text();

export const readBytes = (path: string): Promise<Uint8Array> => Bun.file(path).bytes();

/** Writes the file, making its directory first. */
export async function write(path: string, data: string | Uint8Array): Promise<void> {
  await Bun.write(path, data);
}

/** The size of the file in bytes, or 0 when there is none. */
export async function size(path: string): Promise<number> {
  const f = Bun.file(path);
  return (await f.exists()) ? f.size : 0;
}
