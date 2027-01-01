// The comparison with link.exe (docs/pc-windows-msvc/docs.md, section 11): the same objects and libraries linked by
// link.exe and by xlc. The images and the PDBs are read into lines without addresses (lib/pe), and every line that only
// one of them has must match ACCEPTED, which sections 4 and 7 of that document explain. It runs on Windows x64, whose
// Visual Studio has the libraries of the three machines.
import { readFile } from "node:fs/promises";
import { join } from "pathe";
import { exists } from "../../../lib/fs";
import { describeImage, differences } from "../../../lib/pe/describe";
import { Image } from "../../../lib/pe/image";
import { describePdb } from "../../../lib/pe/pdb";
import { bad, type E2eCase, ok, single } from "../check";
import { type E2eEnv, exec, runProgram } from "../env";
import { crtLib, findMsvc } from "./windows";

/** The differences that stay: `-` a line of link.exe, `+` one of xlc. */
const ACCEPTED: readonly RegExp[] = [
  /^header: [-+] (linker|stack) /,
  /^debug directory: (- type 1[23]|\+ type 16)$/,
  /^load configuration: [-+] guard function count 0x\w+$/,
  /^load configuration: (- guard flags 0x10017500|\+ guard flags 0x10500|- volatile metadata in \.rdata|\+ volatile metadata 0)$/,
  // i686, which has no unwind records: a function that two libraries define, taken from another one.
  /^base relocations: [-+] \d+ of kind 3$/,
  /^PDB: - stream \/(UDTSRCLINEUNDONE|TMCache)$/,
  /^PDB modules: - ((Import:)?KERNEL32\.dll|program\.exp) from /,
  /^PDB symbols: - ((Import:)?KERNEL32\.dll|program\.exp) /,
  /^PDB symbols: - program\.obj 1 of 0x1101$/,
  /^PDB symbols: (- \* Linker \* 1 of 0x113d|[-+] \* Linker \* \d+ of 0x1137)$/,
  /^PDB publics: - (__imp_[\w@]+|__NULL_IMPORT_DESCRIPTOR|__IMPORT_DESCRIPTOR_KERNEL32|.?KERNEL32_NULL_THUNK_DATA) flags 0$/,
];

interface Target {
  triple: string;
  /** The directory of its libraries, of an xwin splat and of Visual Studio. */
  dirs: [string, string];
}

const TARGETS: readonly Target[] = [
  { triple: "x86_64-pc-windows-msvc", dirs: ["x86_64", "x64"] },
  { triple: "aarch64-pc-windows-msvc", dirs: ["aarch64", "arm64"] },
  { triple: "i686-pc-windows-msvc", dirs: ["x86", "x86"] },
];

interface Link {
  name: string;
  source: string;
  /** The options of xlc, for the object too. */
  flags: string[];
  /** The options of xlc for the image alone. */
  image?: string[];
  /** The options and libraries of link.exe that ask for the same. */
  link: string[];
  entry?: boolean;
  dll?: boolean;
  exit?: number;
  /** How many unwind records may differ: a function that two libraries define, taken from another one. */
  otherUnwind?: number;
  /** The machines it is for, without it all: an object for i686 names the functions of Windows without the `at 4` of stdcall. */
  only?: readonly string[];
}

const NONE = ["/nodefaultlib", "kernel32.lib"];
const STATIC = ["libcmt.lib", "libvcruntime.lib", "libucrt.lib", "kernel32.lib"];
const DYNAMIC = ["msvcrt.lib", "vcruntime.lib", "ucrt.lib", "kernel32.lib"];

const LINKS: readonly Link[] = [
  // A program with debug information and without the C runtime.
  { name: "debug", source: "debug_vars.xl", flags: ["-O2", "-g"], link: ["/debug", ...NONE], entry: true, exit: 42 },
  // The static C runtime with control flow guard: its load configuration, its exceptions, its thread-locals.
  { name: "guard", source: "exit.xl", flags: ["-O2", "--guard=cf", "--crt=static"], link: ["/guard:cf", ...STATIC], exit: 42, otherUnwind: 8 },
  // The C runtime in its DLLs. Without debug information both linkers drop what nothing reaches and fold what is equal.
  { name: "dynamic", source: "exit.xl", flags: ["-O2", "--crt=dynamic"], link: DYNAMIC, exit: 42 },
  // A DLL that exports functions and data.
  { name: "exports", source: "win_data_lib.xl", flags: ["-O2", "-g"], image: ["--emit=shared"], link: ["/dll", "/debug", ...NONE], entry: true, dll: true, only: ["x64", "arm64"] },
  // The flag of the shadow stack, in an image with debug information.
  { name: "cet", source: "debug_vars.xl", flags: ["-O2", "-g"], image: ["--cet=on"], link: ["/debug", "/cetcompat", ...NONE], entry: true, exit: 42, only: ["x64"] },
];

async function compare(env: E2eEnv, target: Target, one: Link): Promise<string | undefined> {
  const { vsLib, sdkLib } = await env.once("msvc", () => findMsvc(env));
  const [splat, machine] = target.dirs;
  const LIB = await crtLib(env, splat, machine);
  if (!vsLib || !sdkLib || !LIB) return `no ${machine} libraries of Visual Studio`;
  const dir = await env.dir(`link-exe-${machine}-${one.name}`);
  const file = `program.${one.dll ? "dll" : "exe"}`;
  const [theirs, ours] = [join(dir, "link"), join(dir, "xlc")];
  await Promise.all([env.dir(`link-exe-${machine}-${one.name}/link`), env.dir(`link-exe-${machine}-${one.name}/xlc`)]);
  const object = join(dir, "program.obj");
  const source = [env.src(one.source), ...one.flags, "--allow", "W0301", "--target", target.triple];
  for (const args of [[...source, "--emit=obj", "-o", object], [...source, ...(one.image ?? []), "-o", join(ours, file)]]) {
    const b = await env.build(args, { env: { LIB } });
    if (b.code !== 0) return `build: ${b.output}`;
  }
  const entry = one.entry ? [`/entry:${one.dll ? "_DllMainCRTStartup" : "mainCRTStartup"}`] : [];
  const l = await exec("link", [`${vsLib}/../bin/Hostx64/x64/link.exe`, "/nologo", "/incremental:no", `/machine:${machine}`,
    `/subsystem:${one.dll ? "windows" : "console"}`,
    ...entry, `/out:${file}`, object.replace(/\//g, "\\"), ...one.link], { cwd: theirs, env: { LIB } });
  if (l.code !== 0) return `link.exe: ${l.output}`;
  // xlc makes its object under the name of the output; both are the same object.
  const read = async (from: string) => {
    const report = describeImage(new Image(await readFile(join(from, file))));
    const pdb = join(from, "program.pdb");
    if (await exists(pdb)) for (const [topic, lines] of describePdb(await readFile(pdb))) report.set(topic, lines);
    for (const [topic, lines] of report) report.set(topic, lines.map((line) => line.replaceAll(`${file}.tmp.o`, "program.obj")));
    return report;
  };
  const left = differences(await read(theirs), await read(ours)).filter((line) => !ACCEPTED.some((known) => known.test(line)));
  const unwind = left.filter((line) => line.startsWith("unwind: "));
  if (unwind.length <= (one.otherUnwind ?? 0)) left.splice(0, left.length, ...left.filter((line) => !unwind.includes(line)));
  if (left.length > 0) return `${one.name}:\n${left.join("\n")}`;
  if (one.exit !== undefined && machine !== "arm64") {
    for (const from of [theirs, ours]) {
      const r = await runProgram([join(from, file)]);
      if (r.code !== one.exit) return `${join(from, file)}: exit ${r.code}, want ${one.exit}`;
    }
  }
  return undefined;
}

export function linkExeCases(env: E2eEnv): E2eCase[] {
  if (env.os !== "windows" || env.winArm) return [];
  return TARGETS.map((target) => single(`${target.triple}/link_exe`, async (env) => {
    const { vsLib } = await env.once("msvc", () => findMsvc(env));
    if (!vsLib || !(await exists(`${vsLib}/../bin/Hostx64/x64/link.exe`))) return { kind: "skip", why: "needs link.exe" };
    const found = await Promise.all(LINKS.filter((l) => l.only?.includes(target.dirs[1]) ?? true).map((l) => compare(env, target, l)));
    const wrong = found.filter((f) => f !== undefined);
    return wrong.length === 0 ? ok() : bad("the images differ", wrong.join("\n\n"));
  }));
}
