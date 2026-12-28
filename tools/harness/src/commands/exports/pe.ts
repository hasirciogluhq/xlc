// The export table of a PE image.
// See https://learn.microsoft.com/en-us/windows/win32/debug/pe-format#the-edata-section-image-only

export type Arch = "x64" | "arm64" | "x86";

export interface Export {
  name: string;
  /** Not code: its address lies in a section that is not executable. A forwarder counts as code. */
  data: boolean;
}

const ARCHES: Record<number, Arch> = { 0x8664: "x64", 0xaa64: "arm64", 0x14c: "x86" };
const SCN_EXECUTE = 0x20000000;

interface Section {
  rva: number;
  size: number;
  at: number;
  flags: number;
}

/** The names the image `file` exports, in the order of their bytes. */
export function readExports(file: Uint8Array): { arch: Arch; names: Export[] } {
  const v = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const u16 = (at: number) => v.getUint16(at, true);
  const u32 = (at: number) => v.getUint32(at, true);
  const pe = u32(0x3c);
  if (u16(0) !== 0x5a4d || u32(pe) !== 0x4550) throw new Error("not a PE image");
  const arch = ARCHES[u16(pe + 4)];
  if (!arch) throw new Error(`machine 0x${u16(pe + 4).toString(16)} is not known`);
  const optional = pe + 24;
  const directories = optional + (u16(optional) === 0x20b ? 112 : 96);
  const table = optional + u16(pe + 20);
  const sections: Section[] = [];
  for (let i = 0; i < u16(pe + 6); i++) {
    const at = table + i * 40;
    sections.push({ size: Math.max(u32(at + 8), u32(at + 16)), rva: u32(at + 12), at: u32(at + 20), flags: u32(at + 36) });
  }
  const sectionOf = (rva: number): Section => {
    const s = sections.find((s) => rva >= s.rva && rva < s.rva + s.size);
    if (!s) throw new Error(`no section holds the address 0x${rva.toString(16)}`);
    return s;
  };
  const offset = (rva: number) => {
    const s = sectionOf(rva);
    return s.at + rva - s.rva;
  };
  const text = (rva: number) => {
    const from = offset(rva);
    return new TextDecoder("latin1").decode(file.subarray(from, file.indexOf(0, from)));
  };
  const first = u32(directories);
  const size = u32(directories + 4);
  if (first === 0) return { arch, names: [] };
  const dir = offset(first);
  const addresses = offset(u32(dir + 28));
  const names = offset(u32(dir + 32));
  const ordinals = offset(u32(dir + 36));
  const out: Export[] = [];
  for (let i = 0; i < u32(dir + 24); i++) {
    const address = u32(addresses + u16(ordinals + i * 2) * 4);
    const forwards = address >= first && address < first + size;
    out.push({ name: text(u32(names + i * 4)), data: !forwards && (sectionOf(address).flags & SCN_EXECUTE) === 0 });
  }
  return { arch, names: out };
}
