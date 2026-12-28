import type { Image } from "./image";

const SCN_EXECUTE = 0x20000000;

export interface Export {
  name: string;
  ordinal: number;
  /** Not code: its address lies in a section that is not executable. A forwarder counts as code. */
  data: boolean;
}

/** The names an image exports, in the order of their bytes. */
export function readExports(image: Image): Export[] {
  const { u16, u32 } = image;
  const { rva: first, size } = image.directory(0);
  if (first === 0) return [];
  const dir = image.offset(first);
  const addresses = image.offset(u32(dir + 28));
  const names = image.offset(u32(dir + 32));
  const ordinals = image.offset(u32(dir + 36));
  return Array.from({ length: u32(dir + 24) }, (_, i) => {
    const index = u16(ordinals + i * 2);
    const address = u32(addresses + index * 4);
    const forwards = address >= first && address < first + size;
    const data = !forwards && (image.sectionOf(address).flags & SCN_EXECUTE) === 0;
    return { name: image.text(u32(names + i * 4)), ordinal: u32(dir + 16) + index, data };
  });
}
