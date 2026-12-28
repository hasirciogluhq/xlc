// An image as lines of text by topic, without what depends on where things lie, so that the images two linkers make
// of the same objects can be compared line by line.
import { readExports } from "./exports";
import type { Image } from "./image";

/** The lines of each topic. */
export type Report = Map<string, string[]>;

const hex = (v: number | bigint): string => `0x${v.toString(16)}`;

const DIRECTORIES = ["exports", "imports", "resources", "exceptions", "certificates", "relocations", "debug", "architecture",
  "global pointer", "tls", "load configuration", "bound imports", "import addresses", "delay imports", "clr", "reserved"];

/** The fields of the load configuration: name, offset in a 64-bit and in a 32-bit image, bytes (0: a word), an address. */
const CONFIG: readonly [string, number, number, number, boolean?][] = [
  ["time stamp", 4, 4, 4],
  ["version", 8, 8, 4],
  ["global flags to clear", 0xc, 0xc, 4],
  ["global flags to set", 0x10, 0x10, 4],
  ["critical section timeout", 0x14, 0x14, 4],
  ["lock prefix table", 0x28, 0x20, 0, true],
  ["process heap flags", 0x48, 0x2c, 4],
  ["service pack", 0x4c, 0x34, 2],
  ["dependent load flags", 0x4e, 0x36, 2],
  ["security cookie", 0x58, 0x3c, 0, true],
  ["handler table", 0x60, 0x40, 0, true],
  ["handler count", 0x68, 0x44, 0],
  ["guard check", 0x70, 0x48, 0, true],
  ["guard dispatch", 0x78, 0x4c, 0, true],
  ["guard function table", 0x80, 0x50, 0, true],
  ["guard function count", 0x88, 0x54, 0],
  ["guard flags", 0x90, 0x58, 4],
  ["guard address table", 0xa0, 0x68, 0, true],
  ["guard address count", 0xa8, 0x6c, 0],
  ["guard longjmp table", 0xb0, 0x70, 0, true],
  ["guard longjmp count", 0xb8, 0x74, 0],
  ["dynamic relocations", 0xe0, 0x88, 4],
  ["enclave", 0xf8, 0x9c, 0, true],
  ["volatile metadata", 0x100, 0xa0, 0, true],
  ["guard continuation table", 0x108, 0xa4, 0, true],
  ["guard continuation count", 0x110, 0xa8, 0],
];

function header(m: Image): string[] {
  const { u16, u32, optional: o } = m;
  const w = m.wide ? 8 : 4;
  return [
    `machine ${m.arch}`,
    `characteristics ${hex(u16(m.coff + 18))}`,
    `linker ${m.u8(o + 2)}.${m.u8(o + 3)}`,
    `image base ${hex(m.base)}`,
    `alignment ${hex(u32(o + 32))} ${hex(u32(o + 36))}`,
    `system version ${u16(o + 40)}.${u16(o + 42)}`,
    `image version ${u16(o + 44)}.${u16(o + 46)}`,
    `subsystem ${u16(o + 68)} version ${u16(o + 48)}.${u16(o + 50)}`,
    `checksum ${u32(o + 64) === 0 ? "none" : "set"}`,
    `dll characteristics ${hex(u16(o + 70))}`,
    `stack ${hex(m.word(o + 72))} ${hex(m.word(o + 72 + w))}`,
    `heap ${hex(m.word(o + 72 + 2 * w))} ${hex(m.word(o + 72 + 3 * w))}`,
    `directories ${u32(o + 72 + 4 * w + 4)}`,
  ];
}

function imports(m: Image): string[] {
  const out: string[] = [];
  const { rva } = m.directory(1);
  if (rva === 0) return out;
  for (let at = m.offset(rva); m.u32(at + 12) !== 0; at += 20) {
    const dll = m.text(m.u32(at + 12)).toLowerCase();
    const [names, slots] = [m.u32(at), m.u32(at + 16)];
    for (let k = 0; ; k += m.wide ? 8 : 4) {
      const entry = m.word(m.offset(names + k));
      if (entry === 0n) break;
      // Until the image is loaded a slot holds what the name table does.
      const bound = m.word(m.offset(slots + k)) === entry ? "" : " (the slot differs)";
      const ordinal = entry >> (m.wide ? 63n : 31n) === 1n;
      out.push(`${dll} ${ordinal ? `#${entry & 0xffffn}` : m.text(Number(entry) + 2)}${bound}`);
    }
  }
  return out;
}

function exported(m: Image): string[] {
  const { rva } = m.directory(0);
  if (rva === 0) return [];
  const dir = m.offset(rva);
  const names = readExports(m).map((e) => `${e.name} #${e.ordinal}${e.data ? " data" : ""}`);
  return [`file ${m.text(m.u32(dir + 12))}`, `ordinals from ${m.u32(dir + 16)}, ${m.u32(dir + 20)}`, ...names];
}

/** Where the address `v` leads: its section, without the place in it. */
const place = (m: Image, v: bigint): string => (v === 0n ? "0" : `in ${m.sectionOf(Number(v - m.base)).name}`);

/** The base relocations: the address and the kind of each. */
function* baseRelocations(m: Image): Generator<{ rva: number; kind: number }> {
  const { rva, size } = m.directory(5);
  if (rva === 0) return;
  for (let at = m.offset(rva), end = at + size; at < end; at += m.u32(at + 4)) {
    for (let k = 8; k < m.u32(at + 4); k += 2) {
      const entry = m.u16(at + k);
      if (entry >> 12 !== 0) yield { rva: m.u32(at) + (entry & 0xfff), kind: entry >> 12 };
    }
  }
}

/** The load configuration: its address and its size. */
function configRange(m: Image): { rva: number; size: number } {
  const { rva } = m.directory(10);
  return { rva, size: rva === 0 ? 0 : m.u32(m.offset(rva)) };
}

function config(m: Image): string[] {
  const { rva, size } = configRange(m);
  if (rva === 0) return [];
  const at = m.offset(rva);
  const moved = new Set([...baseRelocations(m)].map((r) => m.offset(r.rva)));
  const out: string[] = [`size ${hex(size)}`];
  for (const [name, wide, narrow, bytes, address] of CONFIG) {
    const off = at + (m.wide ? wide : narrow);
    if (off >= at + size) continue;
    const v = bytes === 2 ? BigInt(m.u16(off)) : bytes === 4 ? BigInt(m.u32(off)) : m.word(off);
    // The loader makes an address of a word with a base relocation, of a 0 too.
    const wrong = moved.has(off) !== (address === true && v !== 0n) ? ", and its base relocation is wrong" : "";
    out.push(`${name} ${address ? place(m, v) : hex(v)}${wrong}`);
  }
  return out;
}

function tls(m: Image): string[] {
  const { rva } = m.directory(9);
  if (rva === 0) return [];
  const at = m.offset(rva);
  const w = m.wide ? 8 : 4;
  const [start, end, index, callbacks] = [0, 1, 2, 3].map((k) => m.word(at + k * w)) as [bigint, bigint, bigint, bigint];
  let count = 0;
  if (callbacks !== 0n) while (m.word(m.offset(Number(callbacks - m.base)) + count * w) !== 0n) count++;
  return [`data ${end - start} bytes and ${m.u32(at + 4 * w)} zeros ${place(m, start)}`, `index ${place(m, index)}`,
    `callbacks ${count}`, `flags ${hex(m.u32(at + 4 * w + 4))}`];
}

function debug(m: Image): string[] {
  const { rva, size } = m.directory(6);
  return Array.from({ length: size / 28 }, (_, i) => `type ${m.u32(m.offset(rva) + i * 28 + 12)}`);
}

/** How many base relocations there are of each kind, but for those of the load configuration. */
function relocations(m: Image): string[] {
  const own = configRange(m);
  const kinds = new Map<number, number>();
  for (const { rva, kind } of baseRelocations(m)) {
    if (rva < own.rva || rva >= own.rva + own.size) kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
  }
  return [...kinds].map(([kind, n]) => `${n} of kind ${kind}`);
}

/** The unwind record of an x86-64 function: the codes, and whether it has a handler or goes on in another record. */
function unwindX64(m: Image, rva: number): string {
  const at = m.offset(rva);
  const count = m.u8(at + 2);
  const flags = m.u8(at) >> 3;
  const tail = at + 4 + ((count + 1) & ~1) * 2;
  const more = flags & 4 ? " chained" : flags & 3 ? ` handler ${m.sectionOf(m.u32(tail)).name}` : "";
  return `${m.bytes(at, 4 + count * 2)}${more}`;
}

/** The unwind record of an arm64 function (.xdata): its header, the epilogs and the codes. */
function unwindArm64(m: Image, rva: number): string {
  const at = m.offset(rva);
  const head = m.u32(at);
  const extended = head >>> 22 === 0;
  const epilogs = extended ? m.u32(at + 4) & 0xffff : (head >>> 22) & 31;
  const words = extended ? (m.u32(at + 4) >> 16) & 0xff : head >>> 27;
  const single = (head >>> 21) & 1;
  const size = (extended ? 8 : 4) + (single ? 0 : epilogs * 4) + words * 4;
  const handler = (head >>> 20) & 1 ? ` handler ${m.sectionOf(m.u32(at + size)).name}` : "";
  return `${m.bytes(at, size)}${handler}`;
}

function unwind(m: Image): string[] {
  const { rva, size } = m.directory(3);
  if (rva === 0) return [];
  const at = m.offset(rva);
  const out: string[] = [];
  let last = 0;
  for (let k = 0; k < size; k += m.arch === "x64" ? 12 : 8) {
    const start = m.u32(at + k);
    if (start < last) out.push("the functions are not in order");
    last = start;
    const word = m.u32(at + k + 4);
    if (m.arch === "x64") out.push(`${word - start} bytes: ${unwindX64(m, m.u32(at + k + 8))}`);
    else out.push(word & 3 ? `packed ${hex(word)}` : unwindArm64(m, word));
  }
  return out;
}

/** The image `m` by topic. */
export function describeImage(m: Image): Report {
  return new Map([
    ["header", header(m)],
    ["sections", m.sections.map((s) => `${s.name} ${hex(s.flags)}`)],
    ["directories", DIRECTORIES.filter((_, i) => m.directory(i).rva !== 0)],
    ["imports", imports(m)],
    ["exports", exported(m)],
    ["load configuration", config(m)],
    ["tls", tls(m)],
    ["debug directory", debug(m)],
    ["base relocations", relocations(m)],
    ["unwind", unwind(m)],
  ]);
}

/** What only one of two reports has, by topic: lines as `- line` of `a` and `+ line` of `b`, with their number. */
export function differences(a: Report, b: Report): string[] {
  const out: string[] = [];
  for (const topic of new Set([...a.keys(), ...b.keys()])) {
    const count = new Map<string, number>();
    for (const line of a.get(topic) ?? []) count.set(line, (count.get(line) ?? 0) + 1);
    for (const line of b.get(topic) ?? []) count.set(line, (count.get(line) ?? 0) - 1);
    for (const [line, n] of count) {
      if (n !== 0) out.push(`${topic}: ${n > 0 ? "-" : "+"} ${line}${Math.abs(n) > 1 ? ` (${Math.abs(n)} times)` : ""}`);
    }
  }
  return out;
}
