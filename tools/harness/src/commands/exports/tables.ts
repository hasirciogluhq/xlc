// The source of the own import tables: one file per DLL in src/link/dlls, read by its index.xl.
import type { Arch } from "../../lib/pe/image";

/** The DLLs with a table: the file, the constant, and whether it is one of the kernel. */
export const LIBRARIES: readonly { dll: string; kernel?: boolean }[] = [
  { dll: "kernel32.dll" },
  { dll: "ntdll.dll" },
  { dll: "user32.dll" },
  { dll: "gdi32.dll" },
  { dll: "advapi32.dll" },
  { dll: "ws2_32.dll" },
  { dll: "bcrypt.dll" },
  { dll: "ucrtbase.dll" },
  { dll: "ntoskrnl.exe", kernel: true },
  { dll: "hal.dll", kernel: true },
  { dll: "fltmgr.sys", kernel: true },
];

const LETTER: Record<Arch, string> = { x64: "x", arm64: "a", x86: "i" };
const WIDTH = 116;

/** One line of a file of `exports read`. */
export function line(dll: string, arch: Arch, name: string, data: boolean): string {
  return `${dll}\t${arch}\t${name}\t${data ? "data" : "code"}\n`;
}

/**
 * The entries of each DLL from the lines of `exports read`: `name`, or `name:MARKS` with `d` for data and, for a name
 * that not every machine has, the letters of those that have it.
 */
export function entries(text: string): Map<string, string[]> {
  const found = new Map<string, Map<string, { arches: Set<Arch>; data: boolean }>>();
  const arches = new Map<string, Set<Arch>>();
  for (const row of text.split("\n")) {
    if (row === "") continue;
    const [dll, arch, name, kind] = row.split("\t") as [string, Arch, string, string];
    const known = LIBRARIES.some((l) => l.dll === dll) && LETTER[arch] !== undefined && (kind === "data" || kind === "code");
    // Printable ASCII without the characters that end an entry or a text.
    if (!known || !/^[!-~]+$/.test(name) || /[:"\\]/.test(name)) throw new Error(`not a line of \`exports read\`: ${row}`);
    const names = found.get(dll) ?? new Map();
    found.set(dll, names);
    const one = names.get(name) ?? { arches: new Set(), data: false };
    names.set(name, one);
    one.arches.add(arch);
    one.data ||= kind === "data";
    arches.set(dll, (arches.get(dll) ?? new Set()).add(arch));
  }
  const out = new Map<string, string[]>();
  for (const [dll, names] of found) {
    const all = arches.get(dll)!.size;
    const list = [...names].map(([name, one]) => {
      const marks = (one.data ? "d" : "") + (one.arches.size < all ? [...one.arches].map((a) => LETTER[a]).sort().join("") : "");
      return marks ? `${name}:${marks}` : name;
    });
    const key = (entry: string) => entry.split(":")[0]!;
    out.set(dll, list.sort((a, b) => (key(a) < key(b) ? -1 : 1)));
  }
  return out;
}

export const fileOf = (dll: string) => dll.replace(/\..*/, "");

/** The xlang source of the table of `dll`. */
export function source(dll: string, list: readonly string[]): string {
  const rows: string[] = [];
  let row = "";
  for (const entry of list) {
    if (row && row.length + 1 + entry.length > WIDTH) {
      rows.push(row);
      row = "";
    }
    row += (row ? " " : "") + entry;
  }
  if (row) rows.push(row);
  return (
    `// What ${dll} of Windows exports. Made by \`exports write\` of the harness (docs/harness.md); not edited by hand.\n` +
    `export const ${fileOf(dll).toUpperCase()}: str = """\n${rows.map((r) => `    ${r}\n`).join("")}    """\n`
  );
}
