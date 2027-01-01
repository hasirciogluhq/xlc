// The listings of src/link/crt: machine code with its instructions beside it. The bytes left of `;` come from the
// assembler; listing.xl in that directory describes the form.
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "pathe";
import { HarnessError } from "../../lib/errors";

export const MACHINES = ["x64", "arm64", "x86"] as const;
export type Machine = (typeof MACHINES)[number];
/** The files of src/link/crt with the code of each machine. */
export const LISTINGS: [Machine, string][] = [...MACHINES.map((m): [Machine, string] => [m, `${m}.xl`]), ["x86", "x86_helpers.xl"]];
type Assemble = (source: string, machine: Machine) => Promise<Uint8Array>;

const TRIPLES = { x64: "x86_64-pc-windows-msvc", arm64: "aarch64-pc-windows-msvc", x86: "i686-pc-windows-msvc" };

/** The names of the relocations, by their number in the object. One of x64 or x86 stands for 4 zero bytes. */
const KINDS: Record<Machine, Record<number, string>> = {
  x64: { 4: "rel", 11: "sec" },
  arm64: { 3: "rel", 4: "page", 6: "add", 7: "load", 9: "seclow", 10: "sechigh" },
  x86: { 6: "abs", 11: "sec", 20: "rel" },
};

const isIntel = (machine: Machine): boolean => machine !== "arm64";

/** Assembles with the llvm-mc of `$PATH` or of Homebrew. */
export async function llvmMc(source: string, machine: Machine): Promise<Uint8Array> {
  const tool = findAssembler();
  if (!tool) throw new HarnessError("llvm-mc is not on PATH");
  const dir = await mkdtemp(join(tmpdir(), "listing-"));
  try {
    await writeFile(join(dir, "in.s"), source);
    const syntax = isIntel(machine) ? ["--x86-asm-syntax=intel"] : [];
    const run = Bun.spawnSync([tool, `--triple=${TRIPLES[machine]}`, ...syntax, "--filetype=obj", "-o", "out.obj", "in.s"], { cwd: dir });
    if (run.exitCode !== 0) throw new HarnessError(run.stderr.toString());
    return await readFile(join(dir, "out.obj"));
  } finally {
    await rm(dir, { recursive: true });
  }
}

export const findAssembler = (): string | null => Bun.which("llvm-mc") ?? Bun.which("/opt/homebrew/opt/llvm/bin/llvm-mc");

/** `text` with the bytes of every instruction made again. */
export async function fill(text: string, machine: Machine, assemble: Assemble = llvmMc): Promise<string> {
  const lines = text.split("\n");
  let from = lines.findIndex((l) => l.trim().startsWith("member "));
  while (from >= 0) {
    const next = lines.findIndex((l, i) => i > from && l.trim().startsWith("member "));
    await fillMember(lines, from, next < 0 ? lines.length : next, machine, assemble);
    from = next;
  }
  return lines.join("\n");
}

async function fillMember(lines: string[], from: number, end: number, machine: Machine, assemble: Assemble): Promise<void> {
  const source = [...(isIntel(machine) ? [".intel_syntax noprefix"] : []), ".text"];
  const code: number[] = [];
  let inText = false;
  for (let i = from; i < end; i++) {
    const line = lines[i]!.trim();
    const label = line.match(/^(\S+):$/)?.[1];
    if (line === "text") inText = true;
    else if (line === "data" || line.startsWith("section ")) inText = false;
    else if (inText && label) source.push(...(label.startsWith("$") ? [] : [`.globl "${label}"`]), `"${label}":`);
    else if (line.includes(";")) {
      const instruction = line.slice(line.indexOf(";") + 1).trim();
      if (/^\d+:$/.test(instruction)) source.push(instruction);
      else {
        source.push(`line${i}:`, machine === "x86" ? pushed(instruction) : instruction);
        code.push(i);
      }
    }
  }
  if (code.length === 0) return;
  const object = readText(await assemble(`${source.join("\n")}\n`, machine));
  const width = isIntel(machine) ? 32 : 12;
  code.forEach((i, k) => {
    const start = object.symbols.get(`line${i}`)!;
    const stop = k + 1 < code.length ? object.symbols.get(`line${code[k + 1]}`)! : object.bytes.length;
    const left = tokens(object, start, stop, machine).join(" ");
    const line = lines[i]!;
    const margin = line.slice(0, line.length - line.trimStart().length);
    lines[i] = `${margin}${left.padEnd(width)} ; ${line.slice(line.indexOf(";") + 1).trim()}`;
  });
}

/** LLVM takes the address in `push offset f` for a byte; the AT&T form says that it has 4. */
const pushed = (instruction: string): string => instruction.replace(/^push offset (\S+)$/, ".att_syntax\npushl $$$1\n.intel_syntax noprefix");

/** The bytes from `start` to `stop`, with a relocation as `KIND:SYMBOL`. */
function tokens(object: Text, start: number, stop: number, machine: Machine): string[] {
  const out: string[] = [];
  for (let at = start; at < stop; at++) {
    const reloc = object.relocs.get(at);
    if (reloc) {
      const kind = KINDS[machine][reloc.type];
      if (!kind) throw new HarnessError(`relocation ${reloc.type} of ${reloc.symbol} has no name`);
      out.push(`${kind}:${reloc.symbol}`);
      if (isIntel(machine)) {
        if (object.bytes.slice(at, at + 4).some((b) => b !== 0)) throw new HarnessError(`${reloc.symbol} has an addend`);
        at += 3;
        continue;
      }
    }
    out.push(object.bytes[at]!.toString(16).padStart(2, "0"));
  }
  return out;
}

interface Text {
  bytes: Uint8Array;
  symbols: Map<string, number>;
  relocs: Map<number, { type: number; symbol: string }>;
}

/** The code section of a COFF object: PE Format, "COFF Object" (https://learn.microsoft.com/windows/win32/debug/pe-format). */
function readText(object: Uint8Array): Text {
  const v = new DataView(object.buffer, object.byteOffset, object.byteLength);
  const symbolsAt = v.getUint32(8, true);
  const count = v.getUint32(12, true);
  const texts = symbolsAt + count * 18;
  const cString = (at: number, most = object.length): string => {
    let end = at;
    while (end < object.length && end < at + most && object[end] !== 0) end++;
    return new TextDecoder().decode(object.slice(at, end));
  };
  const nameAt = (at: number) => (v.getUint32(at, true) === 0 ? cString(texts + v.getUint32(at + 4, true)) : cString(at, 8));
  for (let s = 0; s < v.getUint16(2, true); s++) {
    const head = 20 + v.getUint16(16, true) + s * 40;
    if (cString(head, 8) !== ".text") continue;
    const at = v.getUint32(head + 20, true);
    const symbols = new Map<string, number>();
    for (let i = 0; i < count; i += 1 + object[symbolsAt + i * 18 + 17]!) {
      const entry = symbolsAt + i * 18;
      if (v.getInt16(entry + 12, true) === s + 1) symbols.set(nameAt(entry), v.getUint32(entry + 8, true));
    }
    const relocs = new Map<number, { type: number; symbol: string }>();
    for (let r = 0; r < v.getUint16(head + 32, true); r++) {
      const entry = v.getUint32(head + 24, true) + r * 10;
      relocs.set(v.getUint32(entry, true), { type: v.getUint16(entry + 8, true), symbol: nameAt(symbolsAt + v.getUint32(entry + 4, true) * 18) });
    }
    return { bytes: object.slice(at, at + v.getUint32(head + 16, true)), symbols, relocs };
  }
  throw new HarnessError("the object has no code");
}
