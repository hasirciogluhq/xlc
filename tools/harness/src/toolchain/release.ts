// The released xlc the tree builds with: build/harness/xlc/VERSION/xlc, checked against the
// release's checksums.txt. The version is the pin of pin.ts, or with `latest` the newest
// published release: release candidates count, in semver order, so 1.1.0-rc.3 is newer than
// 1.0.0 and 1.0.0 is newer than 1.0.0-rc.3. A tag whose release is not published yet (no
// checksums.txt) is passed over. The answer is kept in build/harness/xlc/latest.json for
// LATEST_FRESH_MS; when the tags cannot be read, an older answer is used.
import { join } from "pathe";
import { git, unpack } from "../lib/cmd";
import { fail, HarnessError } from "../lib/errors";
import { exists, mkdirs, move, readText, sha256, withTempDir, write } from "../lib/fs";
import { host } from "../lib/host";
import { log } from "../lib/output";
import { repo } from "../lib/paths";
import { download } from "./download";
import { LATEST, pin } from "./pin";

const LATEST_FRESH_MS = 10 * 60 * 1000;
const RELEASE_TAG = /^v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/;

interface LatestAnswer {
  version: string;
  /** Milliseconds since the epoch. */
  at: number;
}

/** Whether the release of `version` is published: its checksums.txt is there. */
async function published(version: string): Promise<boolean> {
  const url = `${pin.xlc.releases}/v${version}/checksums.txt`;
  let r: Response;
  try {
    r = await fetch(url, { method: "HEAD" });
  } catch (e) {
    throw new HarnessError(`cannot fetch ${url}: ${(e as Error).message}`);
  }
  if (r.status === 404) return false;
  if (!r.ok) throw new HarnessError(`cannot fetch ${url}: HTTP ${r.status}`);
  return true;
}

/** The newest published release, asked of the repository's tags. */
async function newestPublished(): Promise<string | undefined> {
  const tags = await git.remoteTags(pin.xlc.repository);
  if (!tags) return undefined;
  const versions = tags.flatMap((t) => RELEASE_TAG.exec(t)?.[1] ?? []).sort((a, b) => Bun.semver.order(b, a));
  for (const v of versions) {
    if (await published(v)) return v;
    log.note(`xlc v${v} is tagged but not published; trying the release before it`);
  }
  fail(`${pin.xlc.repository} has no published release`);
}

async function resolveLatest(): Promise<string> {
  const file = repo.cache("xlc", "latest.json");
  const kept: LatestAnswer | undefined = (await exists(file)) ? JSON.parse(await readText(file)) : undefined;
  if (kept && Date.now() - kept.at < LATEST_FRESH_MS) return kept.version;
  const version = await newestPublished();
  if (!version) {
    if (!kept) fail(`cannot read the tags of ${pin.xlc.repository} to find the newest xlc release`);
    log.note(`cannot read the tags of ${pin.xlc.repository}; using xlc v${kept.version}, the newest found before`);
    return kept.version;
  }
  await mkdirs(repo.cache("xlc"));
  await write(file, `${JSON.stringify({ version, at: Date.now() } satisfies LatestAnswer)}\n`);
  return version;
}

let resolved: Promise<string> | undefined;

/** The xlc version the tree builds with: the pinned one, or the newest published release. */
export function releasedVersion(): Promise<string> {
  return (resolved ??= pin.xlc.version === LATEST ? resolveLatest() : Promise.resolve(pin.xlc.version));
}

/** The checksum of `archive` in the checksums.txt of `version`. */
function checksumOf(sums: Uint8Array, archive: string, version: string): string {
  const line = new TextDecoder().decode(sums).split("\n").find((l) => l.trim().endsWith(` ${archive}`));
  return line?.trim().split(/\s+/)[0] ?? fail(`checksums.txt of v${version} has no line for ${archive}`);
}

/** The path of the released xlc, downloaded on first use. */
export async function fetchReleasedXlc(): Promise<string> {
  const version = await releasedVersion();
  const dir = repo.cache("xlc", version);
  const bin = join(dir, `xlc${host.exe}`);
  if (await exists(bin)) return bin;
  // No release has a Windows arm64 archive; that Windows runs the x64 one under its emulation.
  const os = host.os(), arch = os === "windows" ? "amd64" : host.arch();
  const archive = `xlc_${version}_${os}_${arch}.${os === "windows" ? "zip" : "tar.gz"}`;
  const base = `${pin.xlc.releases}/v${version}`;
  log.note(`fetching ${archive}`);
  const [sums, data] = await Promise.all([download(`${base}/checksums.txt`), download(`${base}/${archive}`)]);
  if (checksumOf(sums, archive, version) !== sha256(data)) fail(`${archive}: the checksum does not match`);
  await withTempDir("xlc", async (tmp) => {
    const file = join(tmp, archive);
    await write(file, data);
    if ((await unpack(file, tmp)) !== 0) fail(`cannot unpack ${archive}`);
    await mkdirs(dir);
    await move(join(tmp, `xlc${host.exe}`), bin);
  });
  return bin;
}
