// A reader of PE images for the tests: the headers, the sections and the data at an address.
// See https://learn.microsoft.com/en-us/windows/win32/debug/pe-format

export type Arch = "x64" | "arm64" | "x86";

const ARCHES: Record<number, Arch> = { 0x8664: "x64", 0xaa64: "arm64", 0x14c: "x86" };

export interface Section {
  name: string;
  rva: number;
  size: number;
  at: number;
  flags: number;
}

export class Image {
  readonly view: DataView;
  readonly arch: Arch;
  /** 64-bit addresses. */
  readonly wide: boolean;
  /** The file offsets of the COFF header and of the optional header. */
  readonly coff: number;
  readonly optional: number;
  readonly base: bigint;
  readonly sections: readonly Section[];

  constructor(readonly file: Uint8Array) {
    this.view = new DataView(file.buffer, file.byteOffset, file.byteLength);
    const pe = this.u32(0x3c);
    if (this.u16(0) !== 0x5a4d || this.u32(pe) !== 0x4550) throw new Error("not a PE image");
    this.coff = pe + 4;
    this.optional = pe + 24;
    const arch = ARCHES[this.u16(this.coff)];
    if (!arch) throw new Error(`machine 0x${this.u16(this.coff).toString(16)} is not known`);
    this.arch = arch;
    this.wide = this.u16(this.optional) === 0x20b;
    this.base = this.wide ? this.view.getBigUint64(this.optional + 24, true) : BigInt(this.u32(this.optional + 28));
    const table = this.optional + this.u16(this.coff + 16);
    this.sections = Array.from({ length: this.u16(this.coff + 2) }, (_, i) => {
      const at = table + i * 40;
      const size = Math.max(this.u32(at + 8), this.u32(at + 16));
      const name = new TextDecoder("latin1").decode(file.subarray(at, at + 8)).replace(/\0.*/, "");
      return { name, size, rva: this.u32(at + 12), at: this.u32(at + 20), flags: this.u32(at + 36) };
    });
  }

  u8 = (at: number): number => this.view.getUint8(at);
  u16 = (at: number): number => this.view.getUint16(at, true);
  u32 = (at: number): number => this.view.getUint32(at, true);
  /** A word of the machine. */
  word = (at: number): bigint => (this.wide ? this.view.getBigUint64(at, true) : BigInt(this.u32(at)));

  /** Data directory `i`: its address and its size, both 0 without one. */
  directory(i: number): { rva: number; size: number } {
    const at = this.optional + (this.wide ? 112 : 96) + i * 8;
    return { rva: this.u32(at), size: this.u32(at + 4) };
  }

  sectionOf(rva: number): Section {
    const s = this.sections.find((s) => rva >= s.rva && rva < s.rva + s.size);
    if (!s) throw new Error(`no section holds the address 0x${rva.toString(16)}`);
    return s;
  }

  /** The file offset of the address `rva`. */
  offset(rva: number): number {
    const s = this.sectionOf(rva);
    return s.at + rva - s.rva;
  }

  /** The text with a zero at its end at `rva`. */
  text(rva: number): string {
    const from = this.offset(rva);
    return new TextDecoder("latin1").decode(this.file.subarray(from, this.file.indexOf(0, from)));
  }

  bytes(at: number, size: number): string {
    return Buffer.from(this.file.subarray(at, at + size)).toString("hex");
  }
}
