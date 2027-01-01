// Windows PE programs, objects and DLLs from any host. `lld-link` links the programs without the
// CRT (`mainCRTStartup`, kernel32 `ExitProcess` through an import library made by
// `llvm-dlltool`). They run where the CPU and the OS allow; elsewhere they are only linked and
// read back with llvm-readobj and llvm-objdump.
import { readdir } from "node:fs/promises";
import { join } from "pathe";
import { exists, readText } from "../../../lib/fs";
import { bad, type E2eCase, head, ok, single, skipCase, type Verdict } from "../check";
import { type E2eEnv, exec, isDir, runProgram } from "../env";

const WIN_PROGRAMS: readonly [string, number][] = [
  ["exit", 42],
  ["packs", 0],
  ["many_args", 0],
  ["try_leave", 0],
  ["try_panic", 0],
  ["backtrace", 0],
  ["entry_args", 0],
  ["win_api", 0],
];

const ARM64 = "aarch64-pc-windows-msvc";
const X64 = "x86_64-pc-windows-msvc";
const X86 = "i686-pc-windows-msvc";

/** The stdout of a tool that reads a file, as text with Unix line ends. */
async function read(tool: string, args: string[], file: string): Promise<string> {
  return (await exec("inspect", [tool, ...args, file])).stdout.replace(/\r/g, "");
}

const readobj = (args: string[], file: string) => read("llvm-readobj", args, file);
const objdump = (args: string[], file: string) => read("llvm-objdump", args, file);

/** Whether a program of `target` runs here: arm64 on Windows on Arm, x86 on any Windows. */
const runsHere = (env: E2eEnv, target: string): boolean => (target.startsWith("aarch64-") ? env.winArm : env.os === "windows");

/** Builds and runs c_abi.xl for a PE target with a clang-cl peer (exit 0, or the number of the call that came back wrong). */
function winCabi(target: string): E2eCase {
  return single(`c_abi/${target}`, async (env) => {
    const dir = await env.dir(`cabi-${target}`);
    const c = await exec("peer", ["clang-cl", `--target=${target}`, "-nologo", "-O2", "-GS-", "-Zl", "-c", "-Fopeer.obj", "--", env.src("c_abi.c")], { cwd: dir });
    if (c.code !== 0) return bad("C peer", c.output);
    const bin = join(dir, "c_abi.exe");
    const b = await env.build([env.src("c_abi.xl"), join(dir, "peer.obj"), "--allow", "W0301", "--target", target, "-o", bin]);
    if (b.code !== 0) return bad("build", b.output);
    const r = await runProgram([bin]);
    return r.code === 0 ? ok() : bad(`call ${r.code} came back wrong`, r.output);
  });
}

/** The x86-64 unwind records: win_unwind.xl walks its own frames with the system's unwinder. */
const winUnwind = single(`${X64}/win_unwind`, async (env) => {
  const dir = await env.dir("win-unwind");
  const bin = join(dir, "win_unwind.exe");
  const b = await env.build([env.src("win_unwind.xl"), "-O3", "--target", X64, "-o", bin]);
  if (b.code !== 0) return bad("build", b.output);
  if (env.has("llvm-readobj")) {
    // Every record decodes, and those of frames that save registers name them.
    const uw = (await exec("inspect", ["llvm-readobj", "--unwind", bin])).output;
    const complaints = uw.split("\n").filter((l) => /warning|error/i.test(l));
    if (complaints.length > 0) return bad("unreadable unwind data", head(complaints.join("\n"), 3));
    if (!/SAVE_NONVOL reg=RBX/.test(uw) || !/SAVE_XMM128 reg=XMM6/.test(uw)) return bad("no save codes in the unwind data", head(uw, 20));
  }
  if (env.os !== "windows") return ok(" (linked; run skipped: needs Windows)");
  const r = await runProgram([bin]);
  return r.code === 0 ? ok() : bad(`exit ${r.code}, want 0`, r.output);
});

/** An exception raised under xlang frames and caught by a C `__try` above them (win_seh.xl, win_seh.c). */
const winSeh = single(`${X64}/win_seh`, async (env) => {
  const dir = await env.dir("win-seh");
  const c = await exec("peer", ["clang-cl", `--target=${X64}`, "-nologo", "-O2", "-GS-", "-Zl", "-c", "-Fopeer.obj", "--", env.src("win_seh.c")], { cwd: dir });
  if (c.code !== 0) return bad("C peer", c.output);
  const bin = join(dir, "win_seh.exe");
  const b = await env.build([env.src("win_seh.xl"), join(dir, "peer.obj"), "-O3", "--allow", "W0301", "--target", X64, "-o", bin]);
  if (b.code !== 0) return bad("build", b.output);
  if (env.os !== "windows") return ok(" (linked; run skipped: needs Windows)");
  const r = await runProgram([bin]);
  return r.code === 0 ? ok() : bad(`exit ${r.code}, want 0`, r.output);
});

/**
 * A program linked with an object of clang-cl, at -O0 and -O3, and with its calls checked: `NAME.xl` returns 0, or the number of the check that
 * failed. win_conventions has the calling conventions. `try`, `defer` and panics go through
 * `register(personality)`: win_seh_try between C frames, win_cxx_exception with C++ exceptions both ways.
 */
const winPeer = (target: string, name: string, peer: string, flags: string[]): E2eCase => single(`${target}/${name}`, async (env) => {
  const dir = await env.dir(`${name}-${target}`);
  const c = await exec("peer", ["clang-cl", `--target=${target}`, "-nologo", "-O2", "-GS-", "-Zl", ...flags, "-c", "-Fopeer.obj", "--", env.src(peer)], { cwd: dir });
  if (c.code !== 0) return bad("peer", c.output);
  for (const level of ["-O0", "-O3", "-O3 --guard=cf", ...(target === X64 ? ["-O0 --cet=on", "-O3 --cet=on"] : [])]) {
    const bin = join(dir, `${name}${level.replace(" ", "")}.exe`);
    const b = await env.build([env.src(`${name}.xl`), join(dir, "peer.obj"), ...level.split(" "), "--allow", "W0301", "--target", target, "-o", bin]);
    if (b.code !== 0) return bad(`build ${level}`, b.output);
    if (!runsHere(env, target)) continue;
    const r = await runProgram([bin]);
    if (r.code !== 0) return bad(`${level}: check ${r.code} failed`, r.output);
  }
  return runsHere(env, target) ? ok() : ok(" (linked; run skipped: needs Windows)");
});

/** Section 3c: the arm64 programs; they run on Windows on Arm. */
function arm64Program([name, code]: [string, number]): E2eCase {
  return single(`aarch64-windows/${name}`, async (env) => {
    const dir = await env.dir(`win-arm64-${name}`);
    const bin = join(dir, `win-${name}.exe`);
    const b = await env.build([env.src(`${name}.xl`), "--target", ARM64, "-o", bin]);
    if (b.code !== 0) return bad("build", b.output);
    if (env.has("llvm-readobj")) {
      const pe =
        (await readobj(["--file-headers"], bin)).includes("IMAGE_FILE_MACHINE_ARM64") &&
        (await readobj(["--coff-imports"], bin)).includes("ExitProcess");
      if (!pe) return bad("not an ARM64 PE importing ExitProcess");
      // The functions have .pdata/.xdata unwind records that llvm-readobj decodes without a complaint.
      const uw = (await exec("inspect", ["llvm-readobj", "--unwind", bin])).output;
      const complaints = uw.split("\n").filter((l) => /warning|error/i.test(l));
      if (!uw.includes("RuntimeFunction") || complaints.length > 0) return bad("no readable unwind data", head(complaints.join("\n"), 3));
    }
    if (!env.winArm) return ok(" (linked; run skipped: needs Windows on Arm)");
    const r = await runProgram([bin]);
    return r.code === code ? ok() : bad(`exit ${r.code}, want ${code}`, r.output);
  });
}

/** Section 3c-x86: the x86-64 and i386 PE programs; they run on Windows (i686 through WOW64). */
function x86Program(target: string, machine: string, [name, code]: [string, number]): E2eCase {
  return single(`${target}/${name}`, async (env) => {
    const dir = await env.dir(`win-${target}-${name}`);
    const bin = join(dir, `win-${target}-${name}.exe`);
    const b = await env.build([env.src(`${name}.xl`), "--target", target, "-o", bin]);
    if (b.code !== 0) return bad("build", b.output);
    if (env.has("llvm-readobj")) {
      const pe =
        (await readobj(["--file-headers"], bin)).includes(`IMAGE_FILE_MACHINE_${machine}`) &&
        (await readobj(["--coff-imports"], bin)).includes("ExitProcess");
      if (!pe) return bad(`not a ${machine} PE importing ExitProcess`);
    }
    if (env.os !== "windows") return ok(" (linked; run skipped: needs Windows)");
    const r = await runProgram([bin]);
    return r.code === code ? ok() : bad(`exit ${r.code}, want ${code}`, r.output);
  });
}

/** Builds every argument list in turn; the verdict of the first that fails, or null. */
async function buildAll(env: E2eEnv, lists: string[][], env2: Record<string, string> = {}): Promise<Verdict | null> {
  for (const args of lists) {
    const b = await env.build(args, { env: env2 });
    if (b.code !== 0) return bad("build", b.output);
  }
  return null;
}

/**
 * Two objects of xlc in one link: each defines the same weak names, and their defaults must not
 * collide. The x86 programs run on Windows, the arm64 one on Windows on Arm.
 */
function twoObjects(target: string): E2eCase {
  return single(`${target}/two_objects`, async (env) => {
    const dir = await env.dir(`two-objects-${target}`);
    const obj = join(dir, `two-${target}.obj`);
    const bin = join(dir, `two-${target}.exe`);
    const v = await buildAll(env, [
      [env.src("two_objects_lib.xl"), "--emit=obj", "--target", target, "-o", obj],
      [env.src("two_objects.xl"), obj, "--allow", "W0301", "--target", target, "-o", bin],
    ]);
    if (v) return v;
    if (!runsHere(env, target)) return ok(" (linked; run skipped: needs Windows)");
    const r = await runProgram([bin]);
    return r.code === 0 ? ok() : bad(`exit ${r.code}, want 0`, r.output);
  });
}

/** `--start-address` and the address of the entry of a PE image: ImageBase + AddressOfEntryPoint. */
async function entryAddress(dll: string): Promise<number> {
  const hdr = await readobj(["--file-headers"], dll);
  const field = (name: string) => Number(new RegExp(`${name}:\\s*(\\S+)`).exec(hdr)?.[1] ?? "0");
  return field("ImageBase") + field("AddressOfEntryPoint");
}

/**
 * The arm64 DLL entry is the COMDAT thunk of the weak `_DllMainCRTStartup` (coff/index.xl), one
 * `b` that must reach the body, whose third instruction compares the reason with 1. lld-link
 * ORs a BRANCH26 distance into the field, and a thunk that carried the offset there jumped into
 * the middle of a hook walker.
 */
async function armDllEntryOk(dll: string): Promise<boolean> {
  const at = await entryAddress(dll);
  const thunk = await objdump(["-d", `--start-address=${at}`, `--stop-address=${at + 4}`], dll);
  let target = "";
  for (const line of thunk.split("\n")) {
    const m = /^.*\sb\s*0x([0-9a-f]*)/.exec(line);
    if (m) {
      target = m[1]!;
      break;
    }
  }
  if (!target) return false;
  const body = Number.parseInt(target, 16);
  const text = await objdump(["-d", `--start-address=${body}`, `--stop-address=${body + 16}`], dll);
  return /cmp\s*x1, #0x1/.test(text);
}

/**
 * Two library objects of xlc, neither with an `@entry`, in a program and in a DLL: both define
 * the weak `_xl_initAll`, `_xl_finiAll` and `_DllMainCRTStartup`, and the `@init` hooks of every
 * object must run (two_libs.xl, two_libs_host.xl). The DLL exports the `export(c)` functions of
 * the added object too (`/EXPORT` directives of its object), checked on every host.
 */
function twoLibs(target: string): E2eCase {
  return single(`${target}/two_libs`, async (env) => {
    const dir = await env.dir(`two-libs-${target}`);
    const t = ["--target", target];
    const v = await buildAll(env, [
      [env.src("two_libs_a.xl"), "--emit=obj", "--allow", "W0301", ...t, "-o", join(dir, "a.obj")],
      [env.src("two_libs_b.xl"), "--emit=obj", ...t, "-o", join(dir, "b.obj")],
      [env.src("two_libs.xl"), join(dir, "a.obj"), join(dir, "b.obj"), "--allow", "W0301", ...t, "-o", join(dir, "two_libs.exe")],
      [env.src("two_libs_a.xl"), join(dir, "b.obj"), "--emit=shared", "--allow", "W0301", ...t, "-o", join(dir, "two_libs.dll")],
      [env.src("two_libs_host.xl"), ...t, "-o", join(dir, "host.exe")],
    ]);
    if (v) return v;
    const dll = join(dir, "two_libs.dll");
    if (env.has("llvm-readobj") && !/Name: twoLibsB$/m.test(await readobj(["--coff-exports"], dll))) {
      return bad("the DLL does not export twoLibsB of the added object");
    }
    if (target === ARM64 && env.hasAll("llvm-readobj", "llvm-objdump") && !(await armDllEntryOk(dll))) {
      return bad("the DLL entry does not reach _DllMainCRTStartup");
    }
    if (!runsHere(env, target)) return ok(" (linked; run skipped: needs Windows)");
    const r1 = await runProgram([join(dir, "two_libs.exe")]);
    const r2 = await runProgram([join(dir, "host.exe")]);
    if (r1.code === 0 && r2.code === 0) return ok();
    return bad(`exit ${r1.code} (program), ${r2.code} (DLL host), want 0 and 0`, `${r1.output}${r2.output}`);
  });
}

/**
 * Imported data: win_data.xl reads `winDataAnswer`, a global the DLL win_data_lib.xl exports
 * (`/EXPORT:winDataAnswer,DATA`). The program's object must reach it through the import address
 * slot `__imp_winDataAnswer` (`__imp__winDataAnswer` on i386), the image must import it from the
 * DLL, and the program exits 42 where it runs. No relocation may name `winDataAnswer` itself: a
 * global initializer holding its address was a plain ADDR64/DIR32 against it, which our linker
 * resolved to the import's code thunk.
 */
function winData(target: string): E2eCase {
  return single(`${target}/win_data`, async (env) => {
    const dir = await env.dir(`win-data-${target}`);
    const t = ["--target", target];
    const v = await buildAll(env, [
      [env.src("win_data_lib.xl"), "--emit=shared", ...t, "-o", join(dir, "win_data_lib.dll")],
      [env.src("win_data.xl"), "--emit=obj", "--allow", "W0301", ...t, "-o", join(dir, "win_data.obj")],
      [env.src("win_data.xl"), join(dir, "win_data_lib.lib"), "--allow", "W0301", ...t, "-o", join(dir, "win_data.exe")],
    ]);
    if (v) return v;
    if (env.has("llvm-readobj")) {
      const relocs = await readobj(["-r"], join(dir, "win_data.obj"));
      if (!/__imp__?winDataAnswer/.test(relocs)) return bad("the object does not load winDataAnswer through __imp_");
      if (/ _?winDataAnswer \(/.test(relocs)) return bad("the object relocates against winDataAnswer, not __imp_");
      const exported = /Name: winDataAnswer$/m.test(await readobj(["--coff-exports"], join(dir, "win_data_lib.dll")));
      const imported = (await readobj(["--coff-imports"], join(dir, "win_data.exe"))).includes("Symbol: winDataAnswer ");
      if (!exported || !imported) return bad("the DLL does not export winDataAnswer or the program does not import it");
    }
    if (!runsHere(env, target)) return ok(" (linked; run skipped: needs Windows)");
    const r = await runProgram([join(dir, "win_data.exe")], { cwd: dir });
    return r.code === 42 ? ok() : bad(`exit ${r.code}, want 42`, r.output);
  });
}

/** The libraries of the static MSVC C runtime of Visual Studio and the Windows SDK, on Windows. */
interface MsvcLibs {
  vsLib?: string;
  sdkLib?: string;
}

const winPath = (p: string): string => p.replace(/\//g, "\\");

export async function findMsvc(env: E2eEnv): Promise<MsvcLibs> {
  if (env.os !== "windows") return {};
  const pf86 = "C:/Program Files (x86)";
  const libs: MsvcLibs = {};
  const vswhere = `${pf86}/Microsoft Visual Studio/Installer/vswhere.exe`;
  if (await exists(vswhere)) {
    const r = await exec("probe", [
      vswhere, "-latest", "-products", "*", "-requires", "Microsoft.VisualStudio.Component.VC.Tools.x86.x64", "-property", "installationPath",
    ]);
    const vs = r.stdout.replace(/[\r\n]/g, "").replace(/\\/g, "/");
    if (vs) {
      const ver = (await readText(`${vs}/VC/Auxiliary/Build/Microsoft.VCToolsVersion.default.txt`).catch(() => "")).replace(/\s/g, "");
      if (ver && (await isDir(`${vs}/VC/Tools/MSVC/${ver}/lib`))) libs.vsLib = `${vs}/VC/Tools/MSVC/${ver}/lib`;
    }
  }
  const kits = `${pf86}/Windows Kits/10/Lib`;
  const versions = (await readdir(kits).catch(() => [] as string[])).filter((d) => d.startsWith("10."));
  const key = (d: string) => d.split(".").map((x) => Number.parseInt(x, 10) || 0);
  versions.sort((a, b) => {
    const [ka, kb] = [key(a), key(b)];
    return (kb[2]! - ka[2]!) || (kb[3]! - ka[3]!);
  });
  for (const d of versions) {
    if (await isDir(`${kits}/${d}/ucrt`)) {
      libs.sdkLib = `${kits}/${d}`;
      break;
    }
  }
  return libs;
}

/** LIB for --crt of one target: XLC_WIN_CRT, else Visual Studio and the SDK, else (x64 only) LIB. */
export async function crtLib(env: E2eEnv, dir: string, msdir: string): Promise<string> {
  const splat = Bun.env.XLC_WIN_CRT;
  if (splat) return [`${splat}/crt/lib/${dir}`, `${splat}/sdk/lib/ucrt/${dir}`, `${splat}/sdk/lib/um/${dir}`].join(";");
  const { vsLib, sdkLib } = await env.once("msvc", () => findMsvc(env));
  if (
    vsLib &&
    sdkLib &&
    (await exists(`${vsLib}/${msdir}/libcmt.lib`)) &&
    (await exists(`${sdkLib}/ucrt/${msdir}/libucrt.lib`)) &&
    (await exists(`${sdkLib}/um/${msdir}/kernel32.lib`))
  ) {
    return [`${vsLib}/${msdir}`, `${sdkLib}/ucrt/${msdir}`, `${sdkLib}/um/${msdir}`].map(winPath).join(";");
  }
  return dir === "x86_64" ? (Bun.env.LIB ?? "") : "";
}

/**
 * --crt=static and --crt=dynamic: the MSVC C runtime, linked by xlc's own PE linker. The image's
 * entry is the CRT's mainCRTStartup (libcmt or msvcrt), which calls the object's C `main`; the
 * object defines no mainCRTStartup of its own then (i386 adds `_` to both). exit.xl exits 42
 * through the CRT's `exit` where it runs: x64 and i686 on any Windows, arm64 on Windows on Arm.
 */
function crt(mode: "static" | "dynamic", target: string, dir: string, msdir: string): E2eCase {
  return single(`${target}/crt-${mode}`, async (env) => {
    const lib = await crtLib(env, dir, msdir);
    if (!lib) return { kind: "skip", why: `no XLC_WIN_CRT, Visual Studio ${msdir} libraries or LIB` };
    const work = await env.dir(`crt-${mode}-${target}`);
    const bin = join(work, `crt-${target}.exe`);
    // An xwin splat is a sysroot; LIB must not be needed then.
    const splat = Bun.env.XLC_WIN_CRT;
    const where = splat ? ["--sysroot", splat] : [];
    const b = await env.build([env.src("exit.xl"), `--crt=${mode}`, ...where, "--target", target, "-o", bin], { env: { LIB: splat ? "" : lib } });
    if (b.code !== 0) return bad("build", b.output);
    // The object has no mainCRTStartup under --crt, so a link that succeeds took the CRT's.
    // Without the CRT the image imports only ExitProcess; the static CRT imports much more of
    // kernel32, and the dynamic one its own DLLs.
    if (env.has("llvm-readobj")) {
      const imports = await readobj(["--coff-imports"], bin);
      if (mode === "static" && imports.split("\n").filter((l) => l.includes("Symbol:")).length < 10) {
        return bad("the image does not import what the C runtime needs", head(imports, 20));
      }
      if (/api-ms-win-crt|ucrtbase/i.test(imports) !== (mode === "dynamic")) {
        return bad(`the image imports the wrong C runtime for ${mode}`, head(imports, 20));
      }
    }
    if (!runsHere(env, target)) return ok(` (linked; run skipped: needs ${target.startsWith("aarch64-") ? "Windows on Arm" : "Windows"})`);
    const r = await runProgram([bin]);
    return r.code === 42 ? ok() : bad(`exit ${r.code}, want 42`, r.output);
  });
}

/** win_stack.xl: large frames on a stack that Windows commits page by page, at -O0 and -O3. */
function winStack(target: string): E2eCase {
  return single(`${target}/win_stack`, async (env) => {
    const dir = await env.dir(`win-stack-${target}`);
    for (const level of ["-O0", "-O3"]) {
      const bin = join(dir, `win_stack${level}.exe`);
      const b = await env.build([env.src("win_stack.xl"), level, "--target", target, "-o", bin]);
      if (b.code !== 0) return bad(`build ${level}`, b.output);
      if (env.has("llvm-readobj") && !/SizeOfStackCommit: 4096$/m.test(await readobj(["--file-headers"], bin))) {
        return bad("the image does not commit 4096 bytes of its stack");
      }
      if (!runsHere(env, target)) continue;
      const r = await runProgram([bin]);
      if (r.code !== 42) return bad(`${level}: exit ${r.code}, want 42`, r.output);
    }
    return runsHere(env, target) ? ok() : ok(" (linked; run skipped: needs Windows)");
  });
}

/**
 * win_guard.xl: calls whose targets control flow guard checks, without the C runtime. Windows refuses the one wrong
 * call of the program (exit 42); in a program without `--guard=cf` it goes through (exit 43).
 */
function winGuard(target: string): E2eCase {
  return single(`${target}/win_guard`, async (env) => {
    const dir = await env.dir(`win-guard-${target}`);
    for (const level of ["-O0", "-O3"]) {
      for (const guard of ["cf", "off"]) {
        const bin = join(dir, `win_guard${level}-${guard}.exe`);
        const b = await env.build([env.src("win_guard.xl"), level, "--target", target, `--guard=${guard}`, "-o", bin]);
        if (b.code !== 0) return bad(`build ${level}`, b.output);
        if (guard === "cf" && env.has("llvm-readobj")) {
          const image = await readobj(["--file-headers", "--coff-load-config"], bin);
          for (const want of [/CHARACTERISTICS_GUARD_CF/, /GuardFlags \[ \(0x10500\)/, /GuardCFFunctionCount: [1-9]/, /GuardCFCheckFunction: 0x[1-9]/]) {
            if (!want.test(image)) return bad(`${level}: the image has no ${want}`, image);
          }
        }
        if (!runsHere(env, target)) continue;
        const r = await runProgram([bin]);
        const want = guard === "cf" ? 42 : 43;
        if (r.code !== want) return bad(`${level} --guard=${guard}: exit ${r.code}, want ${want}`, r.output);
      }
    }
    return runsHere(env, target) ? ok() : ok(" (linked; run skipped: needs Windows)");
  });
}

/**
 * `--cet=on`: the image says that it keeps the shadow stack right, and Windows then ends it at a wrong return.
 * try_panic.xl leaves frames without returning from them. win_cet.xl returns wrongly and tells whether there is a shadow
 * stack at all: it takes a CPU and a Windows that have one.
 */
const winCet: E2eCase = single(`${X64}/win_cet`, async (env) => {
  const dir = await env.dir("win-cet");
  let shadow = false;
  for (const level of ["-O0", "-O3"]) {
    for (const name of ["win_cet", "try_panic", "try_leave"]) {
      const bin = join(dir, `${name}${level}.exe`);
      const b = await env.build([env.src(`${name}.xl`), level, "--target", X64, "--cet=on", "-o", bin]);
      if (b.code !== 0) return bad(`build ${name} ${level}`, b.output);
      if (env.has("llvm-readobj")) {
        const image = await readobj(["--coff-debug-directory"], bin);
        if (!/Type: ExtendedDLLCharacteristics \(0x14\)[^}]*CET_COMPAT/.test(image)) return bad(`${name} ${level}: no CET_COMPAT`, image);
      }
      if (!runsHere(env, X64)) continue;
      const r = await runProgram([bin]);
      if (name === "win_cet") shadow = r.code === 42;
      if (r.code !== 0 && !(name === "win_cet" && (r.code === 42 || r.code === 43))) return bad(`${name} ${level}: exit ${r.code}`, r.output);
    }
  }
  return ok(runsHere(env, X64) ? (shadow ? " (with a shadow stack)" : " (no shadow stack here)") : " (linked; run skipped: needs Windows)");
});

/**
 * win_ucrt.xl: `--crt=ucrt`, a program and its C on ucrtbase.dll, linked through xlc's own import tables: no sysroot
 * and no LIB. The text of an `atexit` function must come out of the buffer of the runtime.
 */
function winUcrt(target: string): E2eCase {
  return single(`${target}/win_ucrt`, async (env) => {
    const dir = await env.dir(`win-ucrt-${target}`);
    const c = await exec("peer", ["clang-cl", `--target=${target}`, "-nologo", "-O1", "-GS-", "-c", "-Fopeer.obj", "--", env.src("win_ucrt.c")], { cwd: dir });
    if (c.code !== 0) return bad("peer", c.output);
    for (const level of ["-O0", "-O3"]) {
      const bin = join(dir, `win_ucrt${level}.exe`);
      const args = [env.src("win_ucrt.xl"), join(dir, "peer.obj"), level, "--crt=ucrt", "--allow", "W0301", "--target", target, "-o", bin];
      const b = await env.build(args, { env: { LIB: "" } });
      if (b.code !== 0) return bad(`build ${level}`, b.output);
      if (!runsHere(env, target)) continue;
      const r = await runProgram([bin]);
      if (r.code !== 42 || !/work\s+end/.test(r.output)) return bad(`${level}: exit ${r.code}, want 42 and "work", "end"`, r.output);
    }
    return runsHere(env, target) ? ok() : ok(" (linked; run skipped: needs Windows)");
  });
}

/** The cl.exe that makes objects for `target`, empty without one. */
async function msvcCompiler(env: E2eEnv, target: string): Promise<string> {
  const { vsLib } = env.os === "windows" ? await env.once("msvc", () => findMsvc(env)) : { vsLib: "" };
  if (!vsLib) return "";
  for (const from of ["Hostx64", "Hostarm64"]) {
    const cl = `${vsLib}/../bin/${from}/${target === ARM64 ? "arm64" : target === X86 ? "x86" : "x64"}/cl.exe`;
    if (await exists(cl)) return cl;
  }
  return "";
}

/**
 * win_ucrt_cpp.xl: C++ on ucrtbase.dll with the defaults of the compiler, by clang-cl and by cl.exe where it is, as a
 * program and as a DLL. The destructors of the globals print when the program ends or the DLL leaves.
 */
function winUcrtCpp(target: string): E2eCase {
  return single(`${target}/win_ucrt_cpp`, async (env) => {
    const cl = await msvcCompiler(env, target);
    const compilers = [...(env.has("clang-cl") ? [["clang-cl", `--target=${target}`]] : []), ...(cl ? [[cl]] : [])];
    if (compilers.length === 0) return { kind: "skip", why: "no clang-cl or cl.exe" };
    const src = env.src("win_ucrt_cpp.xl");
    const allow = ["--allow", "W0301", "--target", target];
    for (const [i, compiler] of compilers.entries()) {
      const dir = await env.dir(`win-ucrt-cpp-${i}-${target}`);
      const at = (name: string) => join(dir, name);
      // Each calls other functions of the runtime to start and end its own.
      for (const [obj, ...options] of [["peer.obj", "-O1"], ["plain.obj", "-O1", "-GS-"], ["slow.obj", "-Od"]]) {
        const last = i === 0 && env.has("clang-cl") ? ["--"] : [];
        const c = await exec("peer", [...compiler, "-nologo", ...options, "-std:c++17", "-EHsc", "-GR", "-c", `-Fo${obj}`, ...last, env.src("win_ucrt_cpp.cpp")], { cwd: dir });
        if (c.code !== 0) return bad(`${obj} by ${compiler[0]}`, c.output);
      }
      const crt = [at("peer.obj"), "--crt=ucrt", ...allow];
      const builds = [
        [src, ...crt, "-o", at("program.exe")],
        [src, at("plain.obj"), "--crt=ucrt", ...allow, "-o", at("plain.exe")],
        [src, at("slow.obj"), "--crt=ucrt", ...allow, "-o", at("slow.exe")],
        [src, "-Dsmash", ...crt, "-o", at("smash.exe")],
        [src, "-Ddll", "--emit=shared", ...crt, "-o", at("ucrt_cpp.dll")],
        [src, "-Dhost", at("ucrt_cpp.lib"), ...allow, "-o", at("host.exe")],
      ];
      for (const args of builds) {
        const b = await env.build(args, { env: { LIB: "" } });
        if (b.code !== 0) return bad(`build ${args.at(-1)}`, b.output);
      }
      if (!runsHere(env, target)) continue;
      for (const name of ["program.exe", "plain.exe", "slow.exe", "host.exe"]) {
        const r = await runProgram([at(name)], { cwd: dir });
        if (r.code !== 42 || !/work\s+thread is gone\s+once is gone\s+global is gone/.test(r.output)) return bad(`${compiler[0]}, ${name}: exit ${r.code}, want 42`, r.output);
      }
      const smashed = await runProgram([at("smash.exe")], { cwd: dir });
      if ([0, 42, 43, 44].includes(smashed.code)) return bad(`${compiler[0]}: the cookie check let a write past the array go (exit ${smashed.code})`, smashed.output);
    }
    return runsHere(env, target) ? ok(` (${compilers.map((k) => k[0]!.split(/[\\/]/).at(-1)).join(", ")})`) : ok(" (linked; run skipped: needs Windows)");
  });
}

/**
 * `/MANIFESTINPUT` and `/MANIFEST`: the embedded manifest has what two files say, and Windows, which refuses a program
 * whose manifest is wrong, starts it. Two values of one attribute are an error, and nothing is written.
 */
function winManifest(target: string): E2eCase {
  return single(`${target}/manifest`, async (env) => {
    const dir = await env.dir(`win-manifest-${target}`);
    const at = (name: string) => join(dir, name);
    const xml = (content: string) => `<?xml version="1.0"?>\n<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0">${content}</assembly>\n`;
    const settings = (one: string) => xml(`<a:application xmlns:a="urn:schemas-microsoft-com:asm.v3"><a:windowsSettings>${one}</a:windowsSettings></a:application>`);
    await Bun.write(at("path.xml"), settings('<longPathAware xmlns="http://schemas.microsoft.com/SMI/2016/WindowsSettings">true</longPathAware>'));
    await Bun.write(at("dpi.xml"), settings('<d:dpiAware xmlns:d="http://schemas.microsoft.com/SMI/2005/WindowsSettings">true</d:dpiAware>'));
    await Bun.write(at("admin.xml"), xml("<trustInfo xmlns='urn:schemas-microsoft-com:asm.v3'><security><requestedPrivileges><requestedExecutionLevel level='requireAdministrator'/></requestedPrivileges></security></trustInfo>"));
    const link = (name: string, ...options: string[]) =>
      env.build([env.src("exit.xl"), "--target", target, ...options.flatMap((o) => ["--link-arg", o]), "-o", at(name)]);
    const merged = await link("merged.exe", "/MANIFEST:EMBED", `/MANIFESTINPUT:${at("path.xml")}`, `/MANIFESTINPUT:${at("dpi.xml")}`);
    if (merged.code !== 0) return bad("build", merged.output);
    const image = Buffer.from(await Bun.file(at("merged.exe")).bytes()).toString("latin1");
    const both = /<windowsSettings><longPathAware [^>]*>true<\/longPathAware><dpiAware [^>]*>true<\/dpiAware><\/windowsSettings>/;
    if (!both.test(image) || !image.includes('level="asInvoker"')) return bad("the image has no merged manifest");
    const beside = await link("beside.exe", "/MANIFEST");
    if (beside.code !== 0 || !(await readText(at("beside.exe.manifest"))).includes("level='asInvoker'")) return bad("no file for /MANIFEST", beside.output);
    const wrong = await link("wrong.exe", "/MANIFEST:EMBED", `/MANIFESTINPUT:${at("admin.xml")}`);
    if (wrong.code === 0 || !wrong.output.includes("admin.xml: `level` of <requestedExecutionLevel>") || (await exists(at("wrong.exe")))) return bad("two levels are no error", wrong.output);
    if (!runsHere(env, target)) return ok(" (linked; run skipped: needs Windows)");
    for (const name of ["merged.exe", "beside.exe"]) {
      const r = await runProgram([at(name)], { cwd: dir });
      if (r.code !== 42) return bad(`${name}: exit ${r.code}, want 42`, r.output);
    }
    return ok();
  });
}

/** win_cookie.xl: a write past the end of a local array ends the program (exit 42), but not with `--gs=off`. */
function winCookie(target: string): E2eCase {
  return single(`${target}/win_cookie`, async (env) => {
    const dir = await env.dir(`win-cookie-${target}`);
    for (const level of ["-O0", "-O3"]) {
      for (const gs of ["on", "off"]) {
        const bin = join(dir, `win_cookie${level}-${gs}.exe`);
        const b = await env.build([env.src("win_cookie.xl"), level, "--target", target, `--gs=${gs}`, "-o", bin]);
        if (b.code !== 0) return bad(`build ${level}`, b.output);
        if (!runsHere(env, target)) continue;
        const r = await runProgram([bin]);
        // 1 to 8: a function that stays in its array computes the wrong value, or the child did not start.
        if ((r.code === 42) !== (gs === "on") || r.code < 42) return bad(`${level} --gs=${gs}: exit ${r.code}`, r.output);
      }
    }
    return runsHere(env, target) ? ok() : ok(" (linked; run skipped: needs Windows)");
  });
}

/** win_crt_dll.xl: a DLL with the C runtime, whose `@init` hook runs after the runtime started, and its program. */
function crtDll(mode: "static" | "dynamic" | "ucrt", target: string, dir: string, msdir: string): E2eCase {
  return single(`${target}/crt-dll-${mode}`, async (env) => {
    const lib = mode === "ucrt" ? "" : await crtLib(env, dir, msdir);
    if (!lib && mode !== "ucrt") return { kind: "skip", why: `no XLC_WIN_CRT, Visual Studio ${msdir} libraries or LIB` };
    const work = await env.dir(`crt-dll-${mode}-${target}`);
    const dll = join(work, "crt_dll.dll");
    const bin = join(work, "crt_dll_host.exe");
    const splat = mode === "ucrt" ? undefined : Bun.env.XLC_WIN_CRT;
    const where = splat ? ["--sysroot", splat] : [];
    const src = env.src("win_crt_dll.xl");
    const allow = ["--allow", "W0301", "--target", target];
    const d = await env.build([src, "-Ddll", "--emit=shared", `--crt=${mode}`, ...where, ...allow, "-o", dll], { env: { LIB: splat ? "" : lib } });
    if (d.code !== 0) return bad("the DLL", d.output);
    const b = await env.build([src, join(work, "crt_dll.lib"), ...allow, "-o", bin]);
    if (b.code !== 0) return bad("the program", b.output);
    if (!runsHere(env, target)) return ok(` (linked; run skipped: needs ${target.startsWith("aarch64-") ? "Windows on Arm" : "Windows"})`);
    const r = await runProgram([bin], { cwd: work });
    return r.code === 42 ? ok() : bad(`exit ${r.code}, want 42`, r.output);
  });
}

/**
 * Section 3e: win_syscall_args.xl makes NT system calls of six and eight arguments whose results
 * show where the kernel found each one. Linked from any host; run on Windows x64 (not under the
 * x64 emulation of Windows on Arm) and on Windows on Arm for arm64.
 */
function winSyscallArgs(target: string, machine: string): E2eCase {
  return single(`${target}/win_syscall_args`, async (env) => {
    const dir = await env.dir(`wsa-${target}`);
    const bin = join(dir, `wsa-${target}.exe`);
    const b = await env.build([env.src("win_syscall_args.xl"), "--target", target, "-o", bin]);
    if (b.code !== 0) return bad("build", b.output);
    if (env.has("llvm-readobj") && !(await readobj(["--file-headers"], bin)).includes(`IMAGE_FILE_MACHINE_${machine}`)) {
      return bad(`not a ${machine} PE`);
    }
    const runs = target.startsWith("aarch64-") ? env.winArm : env.os === "windows" && !env.winArm;
    if (!runs) return ok(` (linked; run skipped: needs ${machine === "ARM64" ? "Windows on Arm" : "x64 Windows"})`);
    const r = await runProgram([bin]);
    return r.code === 0 ? ok() : bad(`exit ${r.code}, want 0`, r.output);
  });
}

/**
 * --sysroot finds a library in both layouts, in names of any case, in the newest version, and for the
 * target's CPU only; without the library directories of the CPU it is an error, and LIB is not read.
 */
const sysroot = single(`${X64}/sysroot`, async (env) => {
  const dir = await env.dir("win-sysroot");
  const lib = join(dir, "probe.lib");
  const made = await env.build([env.src("two_libs_a.xl"), "--emit=static", "--target", X64, "-o", lib]);
  if (made.code !== 0) return bad("library", made.output);
  const good = await Bun.file(lib).bytes();
  // The older version holds a file no linker reads, so taking it fails.
  const files: [string, Uint8Array | string][] = [
    ["splat/sdk/lib/um/x86_64/Probe.Lib", good],
    ["kits/Windows Kits/10/Lib/10.0.9600.0/um/x64/probe.lib", "not a library"],
    ["kits/Windows Kits/10/Lib/10.0.26100.0/um/x64/PROBE.lib", good],
    ["empty/readme", ""],
    // The SDK's directory holds hundreds of files. The order they are read in is the file system's, so eight
    // libraries are asked for: not all of them can be among the first names.
    ...Array.from({ length: 1500 }, (_, i): [string, string] => [`many/sdk/lib/um/x86_64/other${i}.lib`, ""]),
    ...Array.from({ length: 8 }, (_, i): [string, Uint8Array] => [`many/sdk/lib/um/x86_64/Probe${i}.Lib`, good]),
  ];
  for (const [path, bytes] of files) await Bun.write(join(dir, path), bytes);
  const link = (root: string, target: string, libs = ["probe"]) =>
    env.build([env.src("exit.xl"), "--sysroot", join(dir, root), ...libs.flatMap((l) => ["--link-arg", `-l${l}`]), "--target", target, "-o", join(dir, "p.exe")], { env: { LIB: dir } });
  const many = await link("many", X64, Array.from({ length: 8 }, (_, i) => `probe${i}`));
  if (many.code !== 0) return bad("a directory of 1508 files", many.output);
  for (const root of ["splat", "kits"]) {
    const b = await link(root, X64);
    if (b.code !== 0) return bad(`--sysroot ${root}`, b.output);
  }
  for (const [root, target] of [
    ["empty", X64],
    ["splat", ARM64],
  ] as const) {
    const b = await link(root, target);
    if (b.code === 0 || !b.output.includes("has no Windows libraries")) return bad(`--sysroot ${root} for ${target} is not refused`, b.output);
  }
  return ok();
});

/**
 * --emit=driver: win_driver.xl as a `.sys`, read back field by field. It is not loaded here: Windows takes
 * a driver only with test signing on (docs/pc-windows-msvc/docs.md, section 11). What a driver may not do
 * is refused.
 */
function driver(target: string): E2eCase {
  const i386 = target === X86;
  return single(`${target}/driver`, async (env) => {
    const dir = await env.dir(`driver-${target}`);
    const sys = join(dir, "win_driver.sys");
    const b = await env.build([env.src("win_driver.xl"), "--emit=driver", "-O3", "--target", target, "-o", sys]);
    if (b.code !== 0) return bad("build", b.output);
    const image = new DataView((await Bun.file(sys).bytes()).buffer);
    const optional = image.getUint32(0x3c, true) + 24;
    // CheckSumMappedFile: the u16 words without the field, the carries added back, plus the size.
    let sum = 0;
    for (let i = 0; i < image.byteLength; i += 2) {
      if (i !== optional + 64 && i !== optional + 66) sum += image.getUint16(i, true);
    }
    while (sum > 0xffff) sum = (sum & 0xffff) + (sum >>> 16);
    const want = sum + image.byteLength;
    if (image.getUint32(optional + 64, true) !== want) return bad(`CheckSum ${image.getUint32(optional + 64, true)}, want ${want}`);
    if (image.getUint16(optional + 68, true) !== 1) return bad("the subsystem is not NATIVE");
    if (image.getUint16(optional + 70, true) !== (i386 ? 0x540 : 0x160)) return bad("wrong DllCharacteristics");
    const sections = image.getUint16(optional - 18, true);
    const table = optional + image.getUint16(optional - 4, true);
    const code: { rva: number; size: number }[] = [];
    const paging: Record<string, string> = {};
    let functions = { at: 0, count: 0 };
    for (let i = 0; i < sections; i++) {
      const at = table + i * 40;
      const name = String.fromCharCode(...new Uint8Array(image.buffer, at, 8)).replace(/\0+$/, "");
      const size = image.getUint32(at + 8, true);
      const rva = image.getUint32(at + 12, true);
      const file = image.getUint32(at + 20, true);
      const flags = image.getUint32(at + 36, true);
      if ((flags & 0x20000000) !== 0) code.push({ rva, size });
      if ((flags & 0x20000000) !== 0 && flags >>> 31 === 1) return bad("a section both writable and executable");
      paging[name] = (flags & 0x02000000) !== 0 ? "discardable" : (flags & 0x08000000) !== 0 ? "kept" : "pageable";
      if (name === ".pdata") functions = { at: file, count: size / (target === ARM64 ? 8 : 12) };
    }
    const wanted = { ".text": "kept", ".rdata": "kept", ".data": "kept", ...(i386 ? {} : { ".pdata": "kept" }), PAGE: "pageable", INIT: "discardable", ".reloc": "discardable" };
    if (JSON.stringify(Object.entries(paging).sort()) !== JSON.stringify(Object.entries(wanted).sort())) return bad("wrong sections", JSON.stringify(paging));
    // Every function of every section is in the function table, in the order of the addresses; i686 has no such table.
    let last = 0;
    const seen = new Set<number>();
    for (let i = 0; i < functions.count; i++) {
      const start = image.getUint32(functions.at + i * (target === ARM64 ? 8 : 12), true);
      const home = code.findIndex((s) => start >= s.rva && start < s.rva + s.size);
      if (start <= last || home < 0) return bad(`entry ${i} of the function table is out of order or outside the code`);
      last = start;
      seen.add(home);
    }
    if (seen.size !== (i386 ? 0 : 3)) return bad("a code section without unwind data");
    const imports = await readobj(["--coff-imports"], sys);
    if (!/Name: ntoskrnl\.exe/.test(imports) || /kernel32/i.test(imports)) return bad("wrong imports", head(imports, 20));
    // An export list: a function without a name goes by its ordinal, a name it does not hold is an error.
    const list = join(dir, "kernel.def");
    await Bun.write(list, "LIBRARY ntoskrnl.exe\nEXPORTS\n  RtlWriteRegistryValue\n  RtlCreateRegistryKey @1234 NONAME\n");
    const listed = await env.build([env.src("win_driver.xl"), list, "--emit=driver", "--target", target, "-o", sys]);
    if (listed.code !== 0 || !/Symbol:\s+\(1234\)/.test(await readobj(["--coff-imports"], sys))) return bad("no import by ordinal", listed.output);
    await Bun.write(list, "LIBRARY ntoskrnl.exe\nEXPORTS\n  RtlWriteRegistryValues\n  RtlCreateRegistryKey\n");
    const obj = join(dir, "kernel.obj");
    const k = await env.build([env.src("win_driver_part.xl"), "--emit=obj", "--kernel", "--target", target, "-o", obj]);
    if (k.code !== 0 || !(await readobj(["--symbols"], obj)).includes(`Name: @feat.00\n    Value: ${i386 ? 0x40000001 : 0x40000000}\n`)) return bad("--kernel does not mark the object", k.output);
    // Without a `panic` role a failed check is a fast fail: `int 0x29`, `brk #0xf003`.
    const stop = await objdump(["-d", "-j", "PAGE"], obj);
    if (!/int\s+\$0x29|brk\s+#0xf003/.test(stop)) return bad("a failed check is no fast fail", stop);
    const refused: [string, string[], string][] = [
      ["exit.xl", ["--cpu", "haswell", "--target", X64], "cannot use AVX"],
      ["win_syscall_args.xl", ["--target", target], i386 ? "error[E0714]" : "`syscall` in a driver"],
      ["win_api.xl", ["--target", target], "a driver cannot import"],
      ["win_driver.xl", [list, "--target", target], "does not export `RtlWriteRegistryValue`; did you mean `RtlWriteRegistryValues`?"],
      ["win_driver.xl", ["--target", "x86_64-unknown-linux-gnu"], "builds for Windows, not for"],
      ["entry_args.xl", ["--target", target], "error[E0752]"],
    ];
    for (const [source, args, message] of refused) {
      const r = await env.build([env.src(source), "--emit=driver", ...args, "-o", join(dir, "no.sys")]);
      if (r.code === 0 || !r.output.includes(message)) return bad(`${source} ${args.join(" ")} is not refused with ${message}`, r.output);
    }
    return ok();
  });
}

/**
 * An optimized object with debug information, linked by link.exe, which checks what lld-link takes unseen: the order of
 * the function table (LNK1223) and the debug sections (LNK4209, a warning). The program exits 42.
 */
function msvcLink(target: string): E2eCase {
  return single(`${target}/link.exe`, async (env) => {
    const { vsLib, sdkLib } = await env.once("msvc", () => findMsvc(env));
    const link = `${vsLib}/../bin/Hostx64/x64/link.exe`;
    const um = `${sdkLib}/um/${target === ARM64 ? "arm64" : "x64"}`;
    if (!vsLib || !(await exists(link)) || !(await exists(`${um}/kernel32.lib`))) return { kind: "skip", why: "needs link.exe and the SDK" };
    const dir = await env.dir(`link-exe-${target}`);
    const v = await buildAll(env, [[env.src("debug_vars.xl"), "-O2", "-g", "--emit=obj", "--allow", "W0301", "--target", target, "-o", join(dir, "vars.obj")]]);
    if (v) return v;
    const flags = ["/nologo", "/debug", "/nodefaultlib", "/subsystem:console", "/entry:mainCRTStartup", "/out:vars.exe"];
    const l = await exec("link", [link, ...flags, "vars.obj", winPath(`${um}/kernel32.lib`)], { cwd: dir });
    if (l.code !== 0 || /LNK\d/.test(l.output)) return bad("link.exe", l.output);
    const r = await runProgram([join(dir, "vars.exe")]);
    return r.code === 42 ? ok() : bad(`exit ${r.code}, want 42`, r.output);
  });
}

/** Sections 3c and 3c-x86. */
export function windowsCases(env: E2eEnv): E2eCase[] {
  const cases: E2eCase[] = [];
  if (!env.hasAll("lld-link", "llvm-dlltool")) {
    cases.push(skipCase("windows-arm64", "no lld-link or llvm-dlltool"));
  } else {
    cases.push(...WIN_PROGRAMS.map(arm64Program));
    if (env.winArm && env.has("clang-cl")) cases.push(winCabi(ARM64));
  }
  if (!env.hasAll("lld-link", "llvm-dlltool")) {
    cases.push(skipCase("windows-x86", "no lld-link or llvm-dlltool"));
    return cases;
  }
  const x86Rows: [string, string][] = [
    [X64, "AMD64"],
    [X86, "I386"],
  ];
  for (const [target, machine] of x86Rows) {
    for (const row of [...WIN_PROGRAMS, ["asm_widths", 0] as [string, number]]) cases.push(x86Program(target, machine, row));
  }
  cases.push(winUnwind, env.has("clang-cl") ? winSeh : skipCase(`${X64}/win_seh`, "no clang-cl"));
  for (const t of [X64, X86, ARM64]) {
    const both = [winPeer(t, "win_seh_try", "win_seh_try.c", []), winPeer(t, "win_cxx_exception", "win_cxx_exception.cpp", ["-EHs"])];
    cases.push(...(env.has("clang-cl") ? both : [skipCase(`${t}/win_seh_try`, "no clang-cl"), skipCase(`${t}/win_cxx_exception`, "no clang-cl")]));
  }
  for (const t of [X64, X86, ARM64]) {
    cases.push(env.has("clang-cl") ? winPeer(t, "win_conventions", "win_conventions.c", []) : skipCase(`${t}/win_conventions`, "no clang-cl"));
  }
  // The host's own C convention is section 2b; i686 runs through WOW64.
  if (env.os === "windows" && env.has("clang-cl")) cases.push(winCabi(X86));
  if (env.os === "windows") cases.push(heldOutput);
  if (env.os === "windows") cases.push(msvcLink(env.winArm ? ARM64 : X64));
  const all = [X64, X86, ARM64];
  cases.push(...all.map(twoObjects), ...all.map(twoLibs), ...all.map(winData), ...all.map(winStack), ...all.map(winGuard), ...all.map(winCookie));
  cases.push(...all.map((t) => (env.has("clang-cl") ? winUcrt(t) : skipCase(`${t}/win_ucrt`, "no clang-cl"))));
  cases.push(winCet, ...all.map(winManifest));
  cases.push(...all.map(winUcrtCpp), ...all.map((t) => crtDll("ucrt", t, "", "")));
  cases.push(sysroot, ...all.map(driver));
  for (const mode of ["static", "dynamic"] as const) {
    cases.push(crt(mode, X64, "x86_64", "x64"), crt(mode, ARM64, "aarch64", "arm64"), crt(mode, X86, "x86", "x86"));
    cases.push(crtDll(mode, X64, "x86_64", "x64"), crtDll(mode, ARM64, "aarch64", "arm64"), crtDll(mode, X86, "x86", "x86"));
  }
  return cases;
}

/**
 * An output that is still held is replaced as soon as it is let go (writeOutput of
 * src/driver/link_common.xl): win_held.xl runs for a second while exit.xl is built over it. A
 * build right after a run failed with "cannot write" on Windows on Arm.
 */
const heldOutput = single("windows/held-output", async (env) => {
  const dir = await env.dir("held-output");
  const out = join(dir, `p${env.exe}`);
  const first = await env.build([env.src("win_held.xl"), "-o", out]);
  if (first.code !== 0) return bad("first build", first.output);
  const holder = Bun.spawn([out], { stdout: "pipe", stderr: "ignore" });
  try {
    // Its output says that it runs.
    const held = await holder.stdout.getReader().read();
    if (held.done) return bad("win_held did not start");
    const again = await env.build([env.src("exit.xl"), "-o", out]);
    if (again.code !== 0) return bad("build over a held program", again.output);
  } finally {
    await holder.exited;
  }
  const r = await runProgram([out]);
  return r.code === 42 ? ok() : bad(`exit ${r.code}, want 42`, r.output);
});

/** Section 3e. */
export const winSyscallCases = (): E2eCase[] => [winSyscallArgs(X64, "AMD64"), winSyscallArgs(ARM64, "ARM64")];

/**
 * Section 3d on Windows: shared_init.xl as a DLL, checked statically. arm64: a DLL with an entry
 * that exports `libReady` and holds `svc #0xf` for the constant `syscall` number.
 */
const sharedArm64 = single("shared/aarch64-windows", async (env) => {
  const dir = await env.dir("shared-arm64-windows");
  const dll = join(dir, "si.dll");
  const b = await env.build([env.src("shared_init.xl"), "--emit=shared", "--target", ARM64, "-o", dll]);
  if (b.code !== 0) return bad("build", b.output);
  if (!(await readobj(["--coff-exports"], dll)).includes("Name: libReady")) return bad("the DLL does not export libReady");
  if (/AddressOfEntryPoint: 0x0$/m.test(await readobj(["--file-headers"], dll))) return bad("the DLL has no entry");
  if (!/svc.*#0xf/.test(await objdump(["-d"], dll))) return bad("no svc #0xf for syscall(0xf, ...)");
  return ok(" (linked; run skipped: needs Windows on Arm)");
});

/**
 * The first instructions of the entry of an x86-64 DLL, up to its first call. The entry is weak:
 * its address is the COMDAT thunk (coff/index.xl), one `jmp` to the body.
 */
async function entryHead(dll: string): Promise<string> {
  let at = await entryAddress(dll);
  const code = /^ *[0-9a-f]+:/;
  const intel = "--x86-asm-syntax=intel";
  const first = (await objdump(["-d", intel, `--start-address=${at}`, `--stop-address=${at + 16}`], dll)).split("\n").find((l) => code.test(l)) ?? "";
  const jmp = /jmp\s+0x([0-9a-f]+)/.exec(first);
  if (jmp) at = Number.parseInt(jmp[1]!, 16);
  const out: string[] = [];
  for (const l of (await objdump(["-d", intel, `--start-address=${at}`, `--stop-address=${at + 64}`], dll)).split("\n")) {
    if (code.test(l)) out.push(l);
    if (l.includes("\tcall\t")) break;
  }
  return out.join("\n");
}

/**
 * The x86 PE DLLs: x86-64 keeps `libRawClose` (its NT syscall stub holds `syscall`); i686 has no
 * `syscall` (E0714, WOW64 has no direct interface), so shared_init.xl leaves `libRawClose` out
 * there. The x86-64 DLL entry is called by the loader under Win64, where rdi and rsi are
 * callee-saved; the hooks it calls use them as xlang argument registers, so it must save both
 * before its first call.
 */
function sharedX86(target: string): E2eCase {
  return single(`shared/${target}`, async (env) => {
    const dir = await env.dir(`shared-${target}`);
    const dll = join(dir, `si-${target}.dll`);
    const b = await env.build([env.src("shared_init.xl"), "--emit=shared", "--target", target, "-o", dll]);
    if (b.code !== 0) return bad("build", b.output);
    const exports = await readobj(["--coff-exports"], dll);
    if (!exports.includes("Name: libReady")) return bad("the DLL does not export libReady");
    if (/AddressOfEntryPoint: 0x0$/m.test(await readobj(["--file-headers"], dll))) return bad("the DLL has no entry");
    if (target === X64) {
      if (!/syscall$/m.test(await objdump(["-d"], dll))) return bad("no syscall stub for libRawClose");
      const entry = await entryHead(dll);
      if (!/mov\s.*\[rbp - 0x8\], rdi/.test(entry) || !/mov\s.*\[rbp - 0x10\], rsi/.test(entry)) return bad("the DLL entry does not save rdi and rsi (callee-saved on Win64)");
    }
    if (target === X86 && exports.includes("Name: libRawClose")) return bad("the i686 DLL exports libRawClose, which has no syscall on WOW64");
    return ok(" (linked; run skipped: needs Windows)");
  });
}

export function windowsSharedCases(env: E2eEnv): E2eCase[] {
  const cases: E2eCase[] = [];
  if (env.hasAll("lld-link", "llvm-dlltool", "llvm-readobj", "llvm-objdump")) cases.push(sharedArm64);
  else cases.push(skipCase("shared/aarch64-windows", "needs lld-link, llvm-dlltool, llvm-readobj and llvm-objdump"));
  if (env.hasAll("lld-link", "llvm-readobj", "llvm-objdump")) cases.push(sharedX86(X64), sharedX86(X86));
  else cases.push(skipCase("shared/x86-windows", "needs lld-link, llvm-readobj and llvm-objdump"));
  return cases;
}
