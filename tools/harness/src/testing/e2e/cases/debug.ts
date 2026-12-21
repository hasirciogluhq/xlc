// Debug information (`-g`): a real debugger finds the lines of test/e2e/debug_lines.xl and of the
// module it imports, in the function that holds each.
import { existsSync } from "node:fs";
import { join } from "pathe";
import { bad, type E2eCase, ok, single, skipCase, type Verdict } from "../check";
import { type E2eEnv, exec, runProgram } from "../env";

const WANT = [["debug_lines.xl:7", "inner"], ["counter.xl:10", "lib/counter::bump"]] as const;

/** Builds and runs the program; its path, or what went wrong. */
async function program(env: E2eEnv, name: string, flags: string[]): Promise<string | Verdict> {
  const dir = await env.dir(`debug_lines-${name}`);
  const bin = join(dir, `debug_lines${env.exe}`);
  const cache = name === "incremental" ? ["--incremental", "--cache-dir", join(dir, "cache")] : [];
  const b = await env.build([env.src("debug_lines.xl"), "-g", ...flags, ...cache, "-o", bin]);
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

export function debugCases(env: E2eEnv): E2eCase[] {
  if (env.os === "macos") {
    if (!env.hasAll("lldb", "dwarfdump")) return [skipCase("debug_lines", "needs lldb and dwarfdump")];
    return [macLines("native", []), macLines("incremental", []), macLines("x86_64", ["--target", "x86_64-apple-darwin"])];
  }
  if (env.os === "linux") {
    return env.has("gdb") ? [linuxLines("native"), linuxLines("incremental")] : [skipCase("debug_lines", "needs gdb")];
  }
  if (env.os === "windows") return [existsSync(CDB) ? windowsLines : skipCase("debug_lines", "needs cdb")];
  return [];
}
