// macOS: x86-64 under Rosetta, libSystem, a dylib, C++ under --crt, dylib hooks, two library
// objects in a program and a dylib.
import { join } from "pathe";
import { bad, type E2eCase, ok, single, skipCase } from "../check";
import { type E2eEnv, exec, runProgram } from "../env";

/** On an Intel Mac the host programs already run x86-64; on an arm64 Mac they run under Rosetta. */
const ROSETTA: readonly [string, number][] = [
  ["exit", 42],
  ["packs", 0],
  ["many_args", 0],
  ["atomics", 0],
  ["try_leave", 0],
  ["try_panic", 0],
  ["entry_args", 0],
  ["asm_widths", 0],
  ["framework", 0],
];

function rosetta([name, code]: [string, number]): E2eCase {
  return single(
    `x86_64-macos/${name}`,
    async (env) => {
      const dir = await env.dir(`x86-${name}`);
      const bin = join(dir, name);
      const b = await env.build([env.src(`${name}.xl`), "--target", "x86_64-apple-darwin", "-o", bin]);
      if (b.code !== 0) return bad("build", b.output);
      const r = await runProgram(["arch", "-x86_64", bin]);
      return r.code === code ? ok(" (Rosetta)") : bad(`exit ${r.code}, want ${code}`, r.output);
    },
  );
}

/**
 * c_abi with a clang peer: clang's x86-64 object has pc-relative relocations against sections
 * (SIGNED, SIGNED_4 to local data), which xlc's Mach-O linker reads.
 */
const rosettaCabi = single("x86_64-macos/c_abi", async (env) => {
  const dir = await env.dir("x86-c_abi");
  const peer = join(dir, "peer.o");
  const c = await exec("peer", ["cc", "-arch", "x86_64", "-O2", "-fPIC", "-fno-stack-protector", "-c", env.src("c_abi.c"), "-o", peer]);
  if (c.code !== 0) return bad("C peer", c.output);
  const bin = join(dir, "c_abi");
  const b = await env.build([env.src("c_abi.xl"), peer, "--allow", "W0301", "--target", "x86_64-apple-darwin", "-o", bin]);
  if (b.code !== 0) return bad("build", b.output);
  const r = await runProgram(["arch", "-x86_64", bin]);
  return r.code === 0 ? ok(" (Rosetta)") : bad(`call ${r.code} came back wrong`, r.output);
});

/**
 * `-g`: the `.dSYM` bundle next to the program has its UUID and valid DWARF, and lldb finds a line
 * of each module in the function that holds it. lldb does not start the program: a CI runner may
 * not let it. `--incremental` joins the debug sections of two objects.
 */
const debugLines = (name: string, flags: string[]): E2eCase =>
  single(`debug_lines/${name}`, async (env) => {
    const dir = await env.dir(`debug_lines-${name}`);
    const bin = join(dir, "debug_lines");
    const cache = name === "incremental" ? ["--incremental", "--cache-dir", join(dir, "cache")] : [];
    const b = await env.build([env.src("debug_lines.xl"), "-g", ...flags, ...cache, "-o", bin]);
    if (b.code !== 0) return bad("build", b.output);
    const r = await runProgram([bin]);
    if (r.code !== 42) return bad(`exit ${r.code}, want 42`, r.output);
    const ids = (await exec("inspect", ["dwarfdump", "--uuid", bin, `${bin}.dSYM`])).stdout.match(/UUID: \S+/g) ?? [];
    if (ids.length !== 2 || ids[0] !== ids[1]) return bad("the bundle has another UUID than the program", ids.join("\n"));
    const v = await exec("inspect", ["dwarfdump", "--verify", `${bin}.dSYM`]);
    if (v.code !== 0) return bad("dwarfdump --verify", v.output);
    const want = [["debug_lines.xl:7", "inner"], ["counter.xl:10", "lib/counter::bump"]] as const;
    const l = await exec("inspect", ["lldb", "-b", ...want.flatMap(([at]) => ["-o", `breakpoint set -f ${at.replace(":", " -l ")}`]), bin]);
    const missing = want.filter(([at, fn]) => !new RegExp(`\`${fn}\\b.* at ${at.replace(".", "\\.")}\\b`).test(l.output));
    return missing.length === 0 ? ok() : bad(`lldb does not find ${missing.map(([at]) => at).join(", ")}`, l.output);
  });

/** `@library("System")` links libSystem once: the build prints nothing (no "ignoring duplicate libraries"). */
const macSystem = single("mac_system", async (env) => {
  const dir = await env.dir("mac_system");
  const bin = join(dir, "mac_system");
  const b = await env.build([env.src("mac_system.xl"), "-o", bin]);
  if (b.code !== 0) return bad("build", b.output);
  if (b.output !== "") return bad("the build printed output", b.output);
  const r = await runProgram([bin]);
  return r.code === 0 ? ok() : bad(`exit ${r.code}, want 0`, r.output);
});

/** `--target T` of a target that is not the host's own. */
const targetFlags = (t: string): string[] => (t === "native" ? [] : ["--target", t]);

/** `@library("z")`: xlc's own linker loads libz next to libSystem, for both CPUs. */
function macDylib(t: string): E2eCase {
  return single(`mac_dylib/${t}`, async (env) => {
    const dir = await env.dir(`mac_dylib-${t}`);
    const bin = join(dir, "mac_dylib");
    const b = await env.build([env.src("mac_dylib.xl"), ...targetFlags(t), "-o", bin]);
    if (b.code !== 0) return bad("build", b.output);
    const r = await runProgram([bin]);
    return r.code === 0 ? ok() : bad(`exit ${r.code}, want 0`, r.output);
  });
}

/**
 * `--crt` with C++ (crt_cxx.cpp): xlc's own linker loads libc++, binds its names by flat lookup
 * and writes `__unwind_info`, so the exception is caught. A CPU the Mac cannot run has no line.
 */
function crtCxx(cpu: string): E2eCase {
  return {
    key: `crt_cxx/macos-${cpu}`,
    async run(env) {
      const can = await env.once(`arch -${cpu}`, async () => (await exec("probe", ["arch", `-${cpu}`, "/usr/bin/true"])).code === 0);
      if (!can) return [];
      return single(`crt_cxx/macos-${cpu}`, async () => {
        const dir = await env.dir(`crt_cxx-${cpu}`);
        const obj = join(dir, "crt_cxx.o");
        const c = await exec("peer", ["clang++", "-arch", cpu, "-O1", "-c", env.src("crt_cxx.cpp"), "-o", obj]);
        if (c.code !== 0) return bad("build", c.output);
        const bin = join(dir, "crt_cxx");
        const b = await env.build([env.src("crt_cxx.xl"), obj, "--crt", "--allow", "W0301", "--target", `${cpu}-apple-darwin`, "-o", bin]);
        if (b.code !== 0) return bad("build", b.output);
        const r = await runProgram(["arch", `-${cpu}`, bin]);
        return r.code === 42 ? ok() : bad(`exit ${r.code}, want 42`, r.output);
      }).run(env);
    },
  };
}

/**
 * dylib_hooks.xl as a dylib inserted into an xlang program (write.xl, which has its own strong
 * `_xl_initAll`) must run its own `@init` hook first and its own `@fini` hook at exit. An x86-64
 * program runs under Rosetta when started directly; `arch` is a system binary and dyld would
 * drop DYLD_INSERT_LIBRARIES for it.
 */
function dylibHooks(t: string): E2eCase {
  return single(`dylib_hooks/${t}`, async (env) => {
    const dir = await env.dir(`dylib_hooks-${t}`);
    const lib = join(dir, `libdh-${t}.dylib`);
    const host = join(dir, `dh-host-${t}`);
    const a = await env.build([env.src("dylib_hooks.xl"), "--emit=shared", ...targetFlags(t), "-o", lib]);
    if (a.code !== 0) return bad("build", a.output);
    const b = await env.build([env.src("write.xl"), ...targetFlags(t), "-o", host]);
    if (b.code !== 0) return bad("build", b.output);
    const r = await runProgram([host], { env: { DYLD_INSERT_LIBRARIES: lib } });
    if (r.code !== 0) return bad(`exit ${r.code}, want 0`, r.output);
    if (r.output.split("\n")[0] !== "xlc e2e dylib init") return bad("the dylib's @init hook did not run first", r.output);
    if (!r.output.includes("xlc e2e write") || !r.output.includes("xlc e2e dylib fini")) {
      return bad("the host or the dylib's @fini hook did not run", r.output);
    }
    return ok();
  });
}

/**
 * Two library objects of xlc, neither with an `@entry`, in a program and in a dylib (two_libs.xl,
 * two_libs_host.xl): the `@init` hooks of every object must run, not only those of the object
 * whose `_xl_initAll` ld64 kept, and the dylib exports the functions of the added object.
 */
function twoLibs(t: string): E2eCase {
  return single(`two_libs/${t}`, async (env) => {
    const dir = await env.dir(`two-libs-${t}`);
    const f = targetFlags(t);
    const steps: string[][] = [
      [env.src("two_libs_a.xl"), "--emit=obj", "--allow", "W0301", ...f, "-o", join(dir, "a.o")],
      [env.src("two_libs_b.xl"), "--emit=obj", ...f, "-o", join(dir, "b.o")],
      [env.src("two_libs.xl"), join(dir, "a.o"), join(dir, "b.o"), "--allow", "W0301", ...f, "-o", join(dir, "two_libs")],
      [env.src("two_libs_a.xl"), join(dir, "b.o"), "--emit=shared", "--allow", "W0301", ...f, "-o", join(dir, "libtwo_libs.dylib")],
      [env.src("two_libs_host.xl"), ...f, "--link-arg", `-L${dir}`, "--link-arg", `-Wl,-rpath,${dir}`, "-o", join(dir, "host")],
    ];
    for (const args of steps) {
      const b = await env.build(args);
      if (b.code !== 0) return bad("build", b.output);
    }
    const r1 = await runProgram([join(dir, "two_libs")]);
    const r2 = await runProgram([join(dir, "host")]);
    if (r1.code === 0 && r2.code === 0) return ok();
    return bad(`exit ${r1.code} (program), ${r2.code} (dylib host), want 0 and 0`, `${r1.output}${r2.output}`);
  });
}

/** The CPUs of the dylib checks: the host's, and x86-64 under Rosetta on an arm64 Mac. */
const dylibTargets = (env: E2eEnv): string[] => (env.macArm ? ["native", "x86_64-apple-darwin"] : ["native"]);

/** An `@library` framework none of whose functions is called is still loaded (framework.xl). */
const macFramework = single("mac_framework", async (env) => {
  const dir = await env.dir("mac_framework");
  const bin = join(dir, "framework");
  const b = await env.build([env.src("framework.xl"), "-o", bin]);
  if (b.code !== 0) return bad("build", b.output);
  const r = await runProgram([bin]);
  return r.code === 0 ? ok() : bad(`exit ${r.code}, want 0 (AppKit not loaded)`, r.output);
});

/** Section 2m (Rosetta) and 2l (libSystem, dylibs, frameworks, C++). */
export function macCases(env: E2eEnv): E2eCase[] {
  if (env.os !== "macos") return [];
  const cases: E2eCase[] = [];
  if (env.macArm) cases.push(...ROSETTA.map(rosetta), rosettaCabi);
  cases.push(macSystem, macFramework, macDylib("native"),macDylib("x86_64-apple-darwin"));
  if (env.hasAll("lldb", "dwarfdump")) {
    cases.push(debugLines("native", []), debugLines("incremental", []), debugLines("x86_64", ["--target", "x86_64-apple-darwin"]));
  } else cases.push(skipCase("debug_lines", "needs lldb and dwarfdump"));
  if (env.has("clang++")) cases.push(crtCxx("arm64"), crtCxx("x86_64"));
  else cases.push(skipCase("crt_cxx macos", "no clang++"));
  return cases;
}

/** Section 3d on macOS: the dylib hooks and two library objects. */
export function macDylibCases(env: E2eEnv): E2eCase[] {
  if (env.os !== "macos") return [];
  return [...dylibTargets(env).map(dylibHooks), ...dylibTargets(env).map(twoLibs)];
}
