// A PDB as lines of text by topic, for the same use as describe.ts.
// See https://llvm.org/docs/PDB/index.html and https://github.com/microsoft/microsoft-pdb
import type { Report } from "./describe";

const text = (b: Uint8Array, at: number): string => new TextDecoder("latin1").decode(b.subarray(at, b.indexOf(0, at)));
/** The last part of a path; the directory a linker ran in is not compared. */
const leaf = (path: string): string => path.replace(/.*[\\/]/, "");
const pad4 = (n: number): number => (n + 3) & ~3;

class Bytes {
  readonly view: DataView;
  constructor(readonly data: Uint8Array) {
    this.view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  }
  u16 = (at: number): number => this.view.getUint16(at, true);
  u32 = (at: number): number => this.view.getUint32(at, true);
}

/** The streams of the container (MSF). */
function streamsOf(file: Uint8Array): Bytes[] {
  const f = new Bytes(file);
  if (!text(file, 0).startsWith("Microsoft C/C++ MSF 7.00")) throw new Error("not a PDB");
  const block = f.u32(32);
  const gather = (size: number, blockAt: (i: number) => number): Bytes => {
    const out = new Uint8Array(size);
    for (let i = 0; i * block < size; i++) {
      const from = blockAt(i) * block;
      out.set(file.subarray(from, from + Math.min(block, size - i * block)), i * block);
    }
    return new Bytes(out);
  };
  const map = f.u32(52) * block;
  const dir = gather(f.u32(44), (i) => f.u32(map + i * 4));
  const count = dir.u32(0);
  let next = 4 + count * 4;
  return Array.from({ length: count }, (_, i) => {
    const size = dir.u32(4 + i * 4) === 0xffffffff ? 0 : dir.u32(4 + i * 4);
    const first = next;
    next += Math.ceil(size / block) * 4;
    return gather(size, (k) => dir.u32(first + k * 4));
  });
}

/** The streams with a name (stream 1). */
function namedStreams(info: Bytes): Map<string, number> {
  const strings = 32;
  let at = strings + info.u32(28);
  const entries = info.u32(at);
  at += 8;
  for (let k = 0; k < 2; k++) at += 4 + info.u32(at) * 4;
  return new Map(Array.from({ length: entries }, (_, i) => [text(info.data, strings + info.u32(at + i * 8)), info.u32(at + i * 8 + 4)]));
}

/** Where the name of a symbol record starts, after its length and kind. */
const NAME_AT: Record<number, number> = {
  0x1101: 4, 0x1108: 4, 0x110c: 10, 0x110d: 10, 0x110e: 10, 0x110f: 35, 0x1110: 35, 0x1112: 10, 0x1113: 10, 0x1125: 10, 0x1127: 10,
  0x1146: 35, 0x1147: 35, 0x113e: 6,
};

function* symbols(b: Bytes, from: number, end: number): Generator<{ kind: number; at: number; name: string }> {
  for (let at = from; at + 4 <= end; at += 2 + b.u16(at)) {
    const kind = b.u16(at + 2);
    const name = NAME_AT[kind];
    yield { kind, at: at + 4, name: name === undefined ? "" : text(b.data, at + 4 + name) };
  }
}

const kindName = (kind: number): string => `0x${kind.toString(16)}`;

/** The frame data of i686: what the unwinding of a debugger starts from. */
function frames(dbi: Bytes, streams: Bytes[], names: Bytes): string[] {
  const at = 64 + [24, 28, 32, 36, 40, 52].reduce((sum, field) => sum + dbi.u32(field), 0);
  const stream = dbi.u32(48) > 18 ? dbi.u16(at + 18) : 0xffff;
  if (stream === 0xffff) return [];
  const b = streams[stream]!;
  return Array.from({ length: b.data.length / 32 }, (_, i) => {
    const f = i * 32;
    const numbers = `code ${b.u32(f + 4)}, locals ${b.u32(f + 8)}, arguments ${b.u32(f + 12)}, prolog ${b.u16(f + 24)}, saved ${b.u16(f + 26)}, flags ${b.u32(f + 28)}`;
    return `${numbers}: ${text(names.data, 12 + b.u32(f + 20)).trim()}`;
  });
}

/** The file table and the lines of a module: the subsections after its symbols. */
function lines(m: Bytes, from: number, names: Bytes, module: string, files: string[], out: string[]): void {
  const parts: { kind: number; at: number; size: number }[] = [];
  for (let at = from; at + 8 <= m.data.length; at += 8 + pad4(m.u32(at + 4))) parts.push({ kind: m.u32(at), at: at + 8, size: m.u32(at + 4) });
  const table = parts.find((p) => p.kind === 0xf4);
  const fileAt = (id: number): string => (table ? leaf(text(names.data, 12 + m.u32(table.at + id))) : "?");
  if (table) {
    for (let k = 0; k + 6 <= table.size; ) {
      const [size, kind] = [m.data[table.at + k + 4]!, m.data[table.at + k + 5]!];
      const hash = Buffer.from(m.data.subarray(table.at + k + 6, table.at + k + 6 + size)).toString("hex").slice(0, 16);
      files.push(`${module} ${fileAt(k)} ${kind} ${hash}`);
      k = pad4(k + 6 + size);
    }
  }
  for (const p of parts.filter((p) => p.kind === 0xf2)) {
    const columns = m.u16(p.at + 6) & 1;
    for (let k = 12; k < p.size; k += m.u32(p.at + k + 8)) {
      const rows = Array.from({ length: m.u32(p.at + k + 4) }, (_, i) => {
        const at = p.at + k + 12 + i * 8;
        return `${m.u32(at)}:${m.u32(at + 4) & 0xffffff}`;
      });
      out.push(`${module} ${m.u32(p.at + 8)} bytes${columns ? " with columns" : ""}, ${fileAt(m.u32(p.at + k))} ${rows.join(" ")}`);
    }
  }
}

export function describePdb(file: Uint8Array): Report {
  const streams = streamsOf(file);
  const info = streams[1]!;
  const dbi = streams[3]!;
  const named = namedStreams(info);
  const names = streams[named.get("/names") ?? 0]!;
  const info2 = [`version ${info.u32(0)}`, `machine 0x${dbi.u16(58).toString(16)}`, `flags 0x${dbi.u16(56).toString(16)}`,
    `types version ${streams[2]!.u32(0)}`, `ids version ${streams[4]!.u32(0)}`, ...[...named.keys()].map((n) => `stream ${n}`)];
  const [modules, files, kinds, rows, publics, globals] = [[], [], [], [], [], []] as string[][] as [string[], string[], string[], string[], string[], string[]];
  for (let at = 64, end = 64 + dbi.u32(24); at < end; ) {
    const module = text(dbi.data, at + 64);
    const object = text(dbi.data, at + 64 + module.length + 1);
    const stream = dbi.u16(at + 34);
    const size = dbi.u32(at + 36);
    const own = leaf(module);
    modules.push(`${own} from ${leaf(object)}${stream === 0xffff ? " without symbols" : ""}`);
    if (stream !== 0xffff) {
      const m = streams[stream]!;
      const count = new Map<number, number>();
      for (const s of symbols(m, 4, size)) count.set(s.kind, (count.get(s.kind) ?? 0) + 1);
      for (const [kind, n] of count) kinds.push(`${own} ${n} of ${kindName(kind)}`);
      lines(m, size + dbi.u32(at + 40), names, own, files, rows);
    }
    at += pad4(64 + module.length + 1 + object.length + 1);
  }
  const records = streams[dbi.u16(20)]!;
  for (const s of symbols(records, 0, records.data.length)) {
    if (s.kind === 0x110e) publics.push(`${s.name} flags ${records.u32(s.at)}`);
    else globals.push(`${kindName(s.kind)} ${s.name}`);
  }
  return new Map([["PDB", info2], ["PDB modules", modules], ["PDB files", files], ["PDB symbols", kinds], ["PDB lines", rows],
    ["PDB publics", publics], ["PDB globals", globals], ["PDB frames", frames(dbi, streams, names)]]);
}
