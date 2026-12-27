// Debug information (`-g`): a real debugger finds the lines of test/e2e/debug_lines.xl and of the
// module it imports, in the function that holds each.
import { existsSync } from "node:fs";
import { join } from "pathe";
import { bad, type E2eCase, ok, single, skipCase, type Verdict } from "../check";
import { type E2eEnv, exec, runProgram } from "../env";
import { findMsvc } from "./windows";

const WANT = [["debug_lines.xl:7", "inner"], ["counter.xl:10", "lib/counter::bump"]] as const;

/** Builds and runs a program; its path, or what went wrong. */
async function program(env: E2eEnv, name: string, flags: string[], source = "debug_lines"): Promise<string | Verdict> {
  const dir = await env.dir(`${source}-${name}`);
  const bin = join(dir, `${source}${env.exe}`);
  const cache = name === "incremental" ? ["--incremental", "--cache-dir", join(dir, "cache")] : [];
  const b = await env.build([env.src(`${source}.xl`), "-g", ...flags, ...cache, "-o", bin]);
  if (b.code !== 0) return bad("build", b.output);
  const r = await runProgram([bin]);
  return r.code === 42 ? bin : bad(`exit ${r.code}, want 42`, r.output);
}

/**
 * The `.dSYM` bundle next to the program has its UUID and valid DWARF, and lldb finds a line
 * of each module in the function that holds it. lldb does not start the program: a CI runner may
 * not let it. `--incremental` joins the debug sections of two objects.
 */
const macLines = (name: string, flags: string[]): E2eCase =>
  single(`debug_lines/${name}`, async (env) => {
    const built = await program(env, name, flags);
    if (typeof built !== "string") return built;
    const bin = built;
    const ids = (await exec("inspect", ["dwarfdump", "--uuid", bin, `${bin}.dSYM`])).stdout.match(/UUID: \S+/g) ?? [];
    if (ids.length !== 2 || ids[0] !== ids[1]) return bad("the bundle has another UUID than the program", ids.join("\n"));
    const v = await exec("inspect", ["dwarfdump", "--verify", `${bin}.dSYM`]);
    if (v.code !== 0) return bad("dwarfdump --verify", v.output);
    const y = await exec("inspect", ["dwarfdump", "--name", "y", `${bin}.dSYM`]);
    if (!/DW_AT_decl_file\s+\(".*debug_lines\.xl"\)\s+DW_AT_decl_line\s+\(6\)/.test(y.output)) return bad("the variable `y` is not at line 6", y.output);
    const l = await exec("inspect", ["lldb", "-b", ...WANT.flatMap(([at]) => ["-o", `breakpoint set -f ${at.replace(":", " -l ")}`]), bin]);
    const missing = WANT.filter(([at, fn]) => !new RegExp(`\`${fn}\\b.* at ${at.replace(".", "\\.")}\\b`).test(l.output));
    return missing.length === 0 ? ok() : bad(`lldb does not find ${missing.map(([at]) => at).join(", ")}`, l.output);
  });

/**
 * The DWARF in an ELF program: gdb stops at each line, names the function and its caller and shows
 * the variables.
 */
const linuxLines = (name: string): E2eCase =>
  single(`debug_lines/${name}`, async (env) => {
    const bin = await program(env, name, []);
    if (typeof bin !== "string") return bin;
    const g = await exec("inspect", [
      "gdb", "-nx", "-batch", ...WANT.flatMap(([at]) => ["-ex", `break ${at}`]), "-ex", "run", "-ex", "bt", "-ex", "info locals", "-ex", "info args", "-ex", "continue", "-ex", "bt", bin,
    ]);
    const missing = WANT.filter(([at, fn]) => !new RegExp(`^#0 .*${fn} \\(.*${at.replace(".", "\\.")}$`, "m").test(g.output));
    if (missing.length > 0) return bad(`gdb does not stop at ${missing.map(([at]) => at).join(", ")}`, g.output);
    if (!/^y = 0$/m.test(g.output) || !/^x = 0$/m.test(g.output)) return bad("gdb does not show the variables of `inner`", g.output);
    return /^#1 .*debug_lines\.xl:12$/m.test(g.output) ? ok() : bad("gdb does not name the caller", g.output);
  });

const CDB = `C:/Program Files (x86)/Windows Kits/10/Debuggers/${process.arch === "arm64" ? "arm64" : "x64"}/cdb.exe`;

/** The PDB of a Windows program: cdb stops at the line and shows the callers and the variables. */
const windowsLines = single("debug_lines/native", async (env) => {
  const bin = await program(env, "native", []);
  if (typeof bin !== "string") return bin;
  const commands = [".lines -e", ...WANT.map(([at]) => `bu \`${at}\``), "g", "kn", "dv", "g", "kn", "q"].join("; ");
  const c = await exec("inspect", [CDB, "-y", join(bin, ".."), "-c", commands, bin]);
  const missing = WANT.filter(([at, fn]) => !new RegExp(`${fn}\\S* \\[.*${at.replace(".", "\\.").replace(":", " @ ")}\\]`).test(c.output));
  if (missing.length > 0) return bad(`cdb does not stop at ${missing.map(([at]) => at).join(", ")}`, c.output);
  if (!/^\s*x = (0n)?0\s*$/m.test(c.output) || !/^\s*y = (0n)?0\s*$/m.test(c.output)) return bad("cdb does not show the variables of `inner`", c.output);
  return /main\S* \[.*debug_lines\.xl @ 12\]/.test(c.output) ? ok() : bad("cdb does not name the caller", c.output);
});

/** `-O2`: valid DWARF, and each variable of `work` has places, both halves of `p` at one time. */
const macVars = (name: string, flags: string[]): E2eCase =>
  single(`debug_vars/${name}`, async (env) => {
    const bin = await program(env, name, ["-O2", ...flags], "debug_vars");
    if (typeof bin !== "string") return bin;
    const v = await exec("inspect", ["dwarfdump", "--verify", `${bin}.dSYM`]);
    if (v.code !== 0) return bad("dwarfdump --verify", v.output);
    for (const [variable, place] of [["seed", /DW_OP_reg/], ["total", /DW_OP_reg/], ["turns", /DW_OP_implicit_value 0x4 0x03 0x00 0x00 0x00/],["p", /DW_OP_(reg|fbreg)[^,]*, DW_OP_piece 0x4, DW_OP_(reg|fbreg)[^,]*, DW_OP_piece 0x4/]] as const) {
      const d = await exec("inspect", ["dwarfdump", "--name", variable, `${bin}.dSYM`]);
      if (!place.test(d.output)) return bad(`\`${variable}\` has no place`, d.output);
    }
    return ok();
  });

/** `-O3`: the pointers of an inlined call are variables of the type they point to, in registers. */
const macPointers = (name: string, flags: string[]): E2eCase =>
  single(`debug_pointers/${name}`, async (env) => {
    const bin = await program(env, name, ["-O3", ...flags], "debug_pointers");
    if (typeof bin !== "string") return bin;
    const v = await exec("inspect", ["dwarfdump", "--verify", `${bin}.dSYM`]);
    if (v.code !== 0) return bad("dwarfdump --verify", v.output);
    for (const [variable, type, place] of [["p", "Pair", /DW_OP_reg[^,]*, DW_OP_piece 0x4, DW_OP_reg[^,]*, DW_OP_piece 0x4/], ["total", "i32", /DW_OP_reg/]] as const) {
      const d = await exec("inspect", ["dwarfdump", "--name", variable, `${bin}.dSYM`]);
      if (!d.output.includes(`"${type}")`) || !place.test(d.output)) return bad(`\`${variable}\` is not shown as its ${type}`, d.output);
    }
    return ok();
  });

/** `-O3`: gdb shows what the pointers of an inlined call point to. */
const linuxPointers = single("debug_pointers/native", async (env) => {
  const bin = await program(env, "native", ["-O3"], "debug_pointers");
  if (typeof bin !== "string") return bin;
  const show = ["-ex", "print p", "-ex", "print total"];
  const g = await exec("inspect", ["gdb", "-nx", "-batch", "-ex", "break debug_pointers.xl:16", "-ex", "run", ...show, "-ex", "continue", ...show, bin]);
  for (const want of ["= {x = 5, y = 1}", "= {x = 6, y = 6}", "= 11"]) {
    if (!g.output.includes(want)) return bad(`gdb does not show \`${want}\``, g.output);
  }
  return ok();
});

/** `-O2`: gdb shows the variables of `work` each time the loop comes round. */
const linuxVars = single("debug_vars/native", async (env) => {
  const bin = await program(env, "native", ["-O2"], "debug_vars");
  if (typeof bin !== "string") return bin;
  const g = await exec("inspect", ["gdb", "-nx", "-batch", "-ex", "break debug_vars.xl:18", "-ex", "run", "-ex", "info locals", "-ex", "continue", "-ex", "info locals", bin]);
  for (const want of ["total = 7", "turns = 3","seed = 5", "i = 1", "p = {x = 5, y = 6}", "p = {x = 5, y = 11}"]) {
    if (!g.output.includes(want)) return bad(`gdb does not show \`${want}\``, g.output);
  }
  return ok();
});

/** `-O2`: cdb shows the variables of `work` each time the loop comes round. */
const windowsVars = single("debug_vars/native", async (env) => {
  const bin = await program(env, "native", ["-O2"], "debug_vars");
  if (typeof bin !== "string") return bin;
  const c = await exec("inspect", [CDB, "-y", join(bin, ".."), "-c", [".lines -e", "bu `debug_vars.xl:18`", "g", "dv", "dt p", "g", "dv", "dt p", "q"].join("; "), bin]);
  for (const want of [/^\s*total = (0n)?7\s*$/m, /^\s*seed = (0n)?5\s*$/m, /^\s*i = (0n)?1\s*$/m, /\bx\s+: (0n)?5\b/, /\by\s+: (0n)?11\b/]) {
    if (!want.test(c.output)) return bad(`cdb does not show ${want}`, c.output);
  }
  return ok();
});

/** The types of C++ objects of cl.exe: from a precompiled header, and from the PDB of `/Zi`. */
const windowsCpp = single("debug_cpp/win_pdb", async (env) => {
  const { vsLib } = await env.once("msvc", () => findMsvc(env));
  const cl = `${vsLib}/../bin/Hostx64/x64/cl.exe`;
  if (!vsLib || !existsSync(cl)) return { kind: "skip", why: "needs cl.exe" };
  const dir = await env.dir("win-pdb");
  const parts = [
    ["HEADER", "-Z7", "-Ycwin_pdb.h", "-Fpwin_pdb.pch"],
    ["USER", "-Z7", "-Yuwin_pdb.h", "-Fpwin_pdb.pch"],
    ["SERVER", "-Zi", "-Fdtypes.pdb"],
  ] as const;
  for (const [part, ...flags] of parts) {
    const c = await exec("peer", [cl, "-nologo", "-c", "-Od", "-GS-", "-Zl", `-D${part}`, ...flags, `-Fo${part}.obj`, env.src("win_pdb.cpp")], { cwd: dir });
    if (c.code !== 0) return bad(`cl.exe ${part}`, c.output);
  }
  const bin = join(dir, "win_pdb.exe");
  const objects = parts.map(([part]) => join(dir, `${part}.obj`));
  const b = await env.build([env.src("win_pdb.xl"), ...objects, "-g", "--allow", "W0301", "-o", bin]);
  if (b.code !== 0) return bad("build", b.output);
  const r = await runProgram([bin]);
  if (r.code !== 42) return bad(`exit ${r.code}, want 42`, r.output);
  const commands = ["bu win_pdb!ovalArea", "g", "dt win_pdb!Square", "dt win_pdb!Circle", "dt win_pdb!Oval", "dv /t", "kn", "q"].join("; ");
  const c = await exec("inspect", [CDB, "-y", dir, "-c", commands, bin]);
  for (const want of [/\+0x004 inner\s+: Circle/, /\+0x000 radius\s+: Int4B/, /\+0x004 high\s+: Int4B/, /struct Oval o\b/, /win_pdb!ovalArea/]) {
    if (!want.test(c.output)) return bad(`cdb does not show ${want}`, c.output);
  }
  return ok();
});

export function debugCases(env: E2eEnv): E2eCase[] {
  if (env.os === "macos") {
    if (!env.hasAll("lldb", "dwarfdump")) return [skipCase("debug_lines", "needs lldb and dwarfdump")];
    const intel = ["--target", "x86_64-apple-darwin"];
    return [macLines("native", []), macLines("incremental", []), macLines("x86_64", intel), macVars("native", []), macVars("x86_64", intel), macPointers("native", []), macPointers("x86_64", intel)];
  }
  if (env.os === "linux") {
    return env.has("gdb") ? [linuxLines("native"), linuxLines("incremental"), linuxVars, linuxPointers] : [skipCase("debug_lines", "needs gdb")];
  }
  if (env.os === "windows") return existsSync(CDB) ? [windowsLines, windowsVars, ...(env.winArm ? [] : [windowsCpp])] : [skipCase("debug_lines", "needs cdb")];
  return [];
}
