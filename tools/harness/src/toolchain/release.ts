// The released xlc of toolchain.json: build/harness/xlc/VERSION/xlc, checked against the
// release's checksums.txt.
import { join } from "pathe";
import { unpack } from "../lib/cmd";
import { fail } from "../lib/errors";
import { exists, mkdirs, move, sha256, withTempDir, write } from "../lib/fs";
import { host } from "../lib/host";
import { log } from "../lib/output";
import { repo } from "../lib/paths";
import { download } from "./download";
import { pin } from "./pin";

/** The checksum of `archive` in a checksums.txt. */
function checksumOf(sums: Uint8Array, archive: string): string {
  const line = new TextDecoder().decode(sums).split("\n").find((l) => l.trim().endsWith(` ${archive}`));
  return line?.trim().split(/\s+/)[0] ?? fail(`checksums.txt of v${pin.xlc.version} has no line for ${archive}`);
}

/** The path of the released xlc, downloaded on first use. */
export async function fetchReleasedXlc(): Promise<string> {
  const { version } = pin.xlc;
  const dir = repo.cache("xlc", version);
  const bin = join(dir, `xlc${host.exe}`);
  if (await exists(bin)) return bin;
  const os = host.os(), arch = host.arch();
  const archive = `xlc_${version}_${os}_${arch}.${os === "windows" ? "zip" : "tar.gz"}`;
  const base = `${pin.xlc.releases}/v${version}`;
  log.note(`fetching ${archive}`);
  const [sums, data] = await Promise.all([download(`${base}/checksums.txt`), download(`${base}/${archive}`)]);
  if (checksumOf(sums, archive) !== sha256(data)) fail(`${archive}: the checksum does not match`);
  await withTempDir("xlc", async (tmp) => {
    const file = join(tmp, archive);
    await write(file, data);
    if ((await unpack(file, tmp)) !== 0) fail(`cannot unpack ${archive}`);
    await mkdirs(dir);
    await move(join(tmp, `xlc${host.exe}`), bin);
  });
  return bin;
}
