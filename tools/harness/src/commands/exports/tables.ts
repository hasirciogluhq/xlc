// The source of the own import tables: one file per DLL in src/link/dlls, read by its index.xl.
import type { Arch } from "../../lib/pe/image";

/** The API sets of the Universal CRT: names that Windows leads to ucrtbase.dll. */
const CRT_SETS = ["conio", "convert", "environment", "filesystem", "heap", "locale", "math", "multibyte", "private", "process", "runtime",
  "stdio", "string", "time", "utility"];

/** The DLLs with a table: the file, and the directory of System32 it lies in when it is not System32 itself. */
export const LIBRARIES: readonly { dll: string; kernel?: boolean; dir?: string }[] = [
  { dll: "kernel32.dll" },
  { dll: "ntdll.dll" },
  { dll: "user32.dll" },
  { dll: "gdi32.dll" },
  { dll: "advapi32.dll" },
  { dll: "ws2_32.dll" },
  { dll: "bcrypt.dll" },
  { dll: "ucrtbase.dll" },
  ...CRT_SETS.map((set) => ({ dll: `api-ms-win-crt-${set}-l1-1-0.dll`, dir: "downlevel" })),
  { dll: "ntoskrnl.exe", kernel: true },
  { dll: "hal.dll", kernel: true },
  { dll: "fltmgr.sys", kernel: true, dir: "drivers" },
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
  // An API set only forwards, so its file does not say what is data: ucrtbase.dll does.
  const real = found.get("ucrtbase.dll");
  for (const [dll, names] of found) {
    if (dll.startsWith("api-ms-win-crt-")) for (const [name, one] of names) one.data = real?.get(name)?.data ?? false;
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

/** The name of the constant with the table of `dll`. */
export const constantOf = (dll: string) => fileOf(dll).toUpperCase().replaceAll("-", "_");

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
    `export const ${constantOf(dll)}: str = """\n${rows.map((r) => `    ${r}\n`).join("")}    """\n`
  );
}
