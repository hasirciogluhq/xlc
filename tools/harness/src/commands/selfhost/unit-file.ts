// Two units of one package, written by two compilers of the same tree, compared section by section
// (the container: src/unit/format.xl; the sections: docs/units.md). Two sections name the compiler
// by design and are left out: the `compiler=` line of `meta` (the hash of the executable) and
// every `fp:PATH` (a fingerprint covers the compiler). Every other section must be the same bytes:
// the sources, the ASTs, the MIR, the objects, the instances, the compile-time results.
import { readBytes } from "../../lib/fs";

/** The sections of a unit file by name, or a reason it is none. */
export function sections(file: Uint8Array): Map<string, Uint8Array> | string {
  const text = new TextDecoder();
  if (file.length < 12 || text.decode(file.subarray(0, 4)) !== "XLU1") return "not a unit (no XLU1 magic)";
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const count = view.getUint32(8, true);
  const out = new Map<string, Uint8Array>();
  let at = 12;
  for (let i = 0; i < count; i++) {
    if (at + 4 > file.length) return "the section table is cut short";
    const n = view.getUint32(at, true);
    at += 4;
    if (at + n + 16 > file.length) return "the section table is cut short";
    const name = text.decode(file.subarray(at, at + n));
    at += n;
    const offset = Number(view.getBigUint64(at, true));
    const size = Number(view.getBigUint64(at + 8, true));
    at += 16;
    if (offset + size > file.length) return `section ${name} lies past the end`;
    out.set(name, file.subarray(offset, offset + size));
  }
  return out;
}

/** The `meta` section without its `compiler=` line. */
const metaWithoutCompiler = (meta: Uint8Array): string =>
  new TextDecoder()
    .decode(meta)
    .split("\n")
    .filter((l) => !l.startsWith("compiler="))
    .join("\n");

/** The sections of two units that differ, apart from the ones that name the compiler; none when they agree. */
export async function unitDifferences(a: string, b: string): Promise<string[]> {
  const [sa, sb] = [sections(await readBytes(a)), sections(await readBytes(b))];
  if (typeof sa === "string") return [`A: ${sa}`];
  if (typeof sb === "string") return [`B: ${sb}`];
  const problems: string[] = [];
  for (const [name, x] of sa) {
    const y = sb.get(name);
    if (!y) problems.push(`only A has section ${name}`);
    else if (name.startsWith("fp:")) continue;
    else if (name === "meta" ? metaWithoutCompiler(x) !== metaWithoutCompiler(y) : Buffer.compare(x, y) !== 0) {
      problems.push(`section ${name} differs (${x.length} vs ${y.length} bytes)`);
    }
  }
  for (const name of sb.keys()) if (!sa.has(name)) problems.push(`only B has section ${name}`);
  return problems;
}
