/** The SHA-256 of the data, in hex. */
export function sha256(data: Uint8Array | string): string {
  return new Bun.CryptoHasher("sha256").update(data).digest("hex");
}

/** The SHA-256 of a file, in hex. */
export async function sha256File(path: string): Promise<string> {
  return sha256(await Bun.file(path).bytes());
}
