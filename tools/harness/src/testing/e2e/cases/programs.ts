// Native programs of the host: each is compiled with no stdlib, started, and its exit code and
// output checked. Then a lowering error in an executable build, and compile-time evaluation on a
// 1 MB stack.
import { join } from "pathe";
import { exists, mkdirs, sha256File, write } from "../../../lib/fs";
import { bad, type E2eCase, ok, single, skipCase, tail } from "../check";
import { exec, runProgram } from "../env";

interface Program {
  name: string;
  code: number;
  /** A text the output must hold. */
  want?: string;
  /** Runs on Windows too. */
  windows: boolean;
  flags?: string[];
  /** The source under test/e2e, when it is not `name`. */
  source?: string;
}

const p = (name: string, code = 0, more: Partial<Program> = {}): Program => ({ name, code, windows: true, ...more });

export const HOST_PROGRAMS: readonly Program[] = [
  p("exit", 42),
  p("write", 0, { want: "xlc e2e write", windows: false }),
  p("syscall_registers", 0, { want: "xlc e2e registers", windows: false, flags: ["-O2"] }),
  p("syscall_literal", 0, { want: "xlc e2e literal", windows: false }),
  p("packs"),
  p("layout_queries"),
  p("layout_attrs"),
  p("many_args"),
  p("atomics"),
  p("float_to_int64"),
  p("int64_to_float"),
  p("const_globals"),
  p("f32_ops"),
  p("init_hooks"),
  p("inline_asm"),
  p("asm_widths"),
  p("try_leave"),
  p("try_panic"),
  p("entry_args"),
  p("new_init"),
  p("nested_literals"),
  p("syscall_shadow"),
  p("literal_bitnot"),
  p("c_names"),
  p("asm_clobbers"),
  p("arm64_asm_branches"),
  // The register allocator runs from -O1 up.
  p("reg_locals", 0, { flags: ["-O2"] }),
  p("zero_reg_local", 0, { flags: ["-O2"] }),
  p("reg_alloc", 0, { flags: ["-O2"] }),
  p("isel_forms", 0, { flags: ["-O2"] }),
  p("operand_forms", 0, { flags: ["-O2"] }),
  p("machine_code", 0, { flags: ["-O2"] }),
  p("array_repeat", 0, { flags: ["-O2"] }),
  p("aggregate_copy", 0, { flags: ["-O2"] }),
  p("arm32_operands", 0, { flags: ["-O2"] }),
  // Jump tables and compare trees of switch (common/switch.xl) run from -O1 up.
  p("switch_dispatch"),
  p("switch_dispatch_o2", 0, { flags: ["-O2"], source: "switch_dispatch" }),
  // The locals a landing pad does not name are in registers, the ones it names are not.
  p("try_panic_o2", 0, { flags: ["-O2"], source: "try_panic" }),
  p("backtrace"),
  p("backtrace_o2", 0, { flags: ["-O2"], source: "backtrace" }),
  p("backtrace_incremental", 0, { flags: ["--incremental"], source: "backtrace" }),
  p("backtrace_off", 60, { flags: ["--backtrace=off"], source: "backtrace" }),
  p("config_values", 0, { flags: ["-D", "port=4433", "-D", "tag=xl", "-D", "fast"] }),
  p("incremental", 42, { flags: ["--incremental"] }),
  // The test entry takes argc and argv, which a Windows program without the stdlib cannot get
  // (E0755).
  p("inline_tests", 42, { flags: ["--test"], windows: false }),
];

function hostProgram(row: Program): E2eCase {
  return single(row.name, async (env) => {
    const dir = await env.dir(`host-${row.name}`);
    const bin = join(dir, `${row.name}${env.exe}`);
    const b = await env.build([env.src(`${row.source ?? row.name}.xl`), ...(row.flags ?? []), "-o", bin]);
    if (b.code !== 0) return bad("build", b.output);
    const r = await runProgram([bin]);
    if (r.code !== row.code) return bad(`exit ${r.code}, want ${row.code}`, r.output);
    if (row.want && !r.output.includes(row.want)) return bad(`stdout lacks '${row.want}'`, r.output);
    return ok();
  });
}

/** The build prints the diagnostic, exits 1 and writes no executable (lower_error.xl). */
const lowerError = single("lower_error", async (env) => {
  const dir = await env.dir("lower_error");
  const bin = join(dir, `lower_error${env.exe}`);
  const r = await env.build([env.src("lower_error.xl"), "-o", bin]);
  if (r.code !== 1) return bad(`exit ${r.code}, want 1`, r.output);
  if (!r.output.includes("error[E0709]")) return bad("no E0709 diagnostic", r.output);
  if (await exists(bin)) return bad("an executable was written");
  return ok();
});

/**
 * An executable lowers a library function's body only once a lowered body names it: the
 * uncalled `unused` of lib/lazylib does not lower, yet the executable builds and runs;
 * `--check` lowers everything and reports it (lazy_lib.xl).
 */
const lazyLib = single("lazy_lib", async (env) => {
  const dir = await env.dir("lazy_lib");
  const bin = join(dir, `lazy_lib${env.exe}`);
  const root = ["-M", `lazylib=${env.src("lib", "lazylib")}`];
  const b = await env.build([env.src("lazy_lib.xl"), ...root, "-o", bin]);
  if (b.code !== 0) return bad("build", b.output);
  const r = await runProgram([bin]);
  if (r.code !== 0) return bad(`exit ${r.code}, want 0`, r.output);
  const c = await env.build([env.src("lazy_lib.xl"), ...root, "--check"]);
  if (c.code !== 1 || !c.output.includes("error[E0708]")) return bad(`--check: exit ${c.code}, want 1 with E0708`, c.output);
  return ok();
});

/**
 * The directory of the source is not in the output: a failed contract names its file by the module. Only the
 * backtrace table holds paths, so it is off.
 */
const sourceDirectory = single("source_directory", async (env) => {
  const work = await env.dir("source_directory");
  const digests: string[] = [];
  for (const name of ["a", "longer"]) {
    const dir = join(work, name);
    await mkdirs(join(dir, "part"));
    await write(join(dir, "part", "half.xl"), "export fn half(x: i32) -> i32\n    requires x > 0\n{\n    return x / 2\n}\n");
    await write(
      join(dir, "main.xl"),
      'from "part/half" import half\nregister(panic) fn stop(m: *u8) -> never { while true { } }\n' +
        "fn twice(x: i32) -> i32\n    ensures result >= x\n{\n    return x + x\n}\n" +
        "export(c) fn run(x: i32) -> i32 { return half(twice(x)) }\n",
    );
    const out = join(dir, "out.o");
    const b = await env.build([join(dir, "main.xl"), "--emit=obj", "--backtrace=off", "-o", out]);
    if (b.code !== 0) return bad("build", b.output);
    const text = Buffer.from(await Bun.file(out).arrayBuffer()).toString("latin1");
    if (!text.includes("requires x > 0 (part/half.xl:2:")) return bad("the message does not name part/half.xl");
    digests.push(await sha256File(out));
  }
  return digests[0] === digests[1] ? ok() : bad("the same source in another directory gives other bytes");
});

/** `--log=PATH` writes a JSON record of the run with its stages and exit code (src/cli/log.xl). */
const logRecord = single("log_record", async (env) => {
  const dir = await env.dir("log_record");
  const bin = join(dir, `exit${env.exe}`);
  const path = join(dir, "logs", "xlc.json");
  const b = await env.build([env.src("exit.xl"), `--log=${path}`, "-o", bin]);
  if (b.code !== 0) return bad("build", b.output);
  let rec: { exitCode?: number; stages?: { name: string; ms: number }[] };
  try {
    rec = JSON.parse(await Bun.file(path).text());
  } catch (e) {
    return bad(`the log is not JSON: ${String(e)}`);
  }
  const names = (rec.stages ?? []).map((s) => s.name);
  if (rec.exitCode !== 0) return bad(`exitCode ${rec.exitCode}, want 0`);
  for (const want of ["load", "hir", "codegen", "link"]) {
    if (!names.includes(want)) return bad(`no stage ${want} in ${names.join(",")}`);
  }
  return ok();
});

/**
 * The interpreter recursed on the host stack, so `deep()` in ct_failed.xl crashed the compiler
 * on Windows (a 1 MB main stack) before its 512-call limit. With a 1 MB stack the check exits 1
 * with every E0783. Where `ulimit -s` cannot be set the check runs on the default stack; Windows
 * has the 1 MB stack by default.
 */
const ctStack = single("ct_stack", async (env) => {
  const file = env.src("..", "unit", "diag", "ct_failed.xl");
  const argv =
    env.os === "windows"
      ? [env.xlc.path, "--check", file]
      : ["/bin/sh", "-c", 'ulimit -s 1024 2>/dev/null; exec "$@"', "sh", env.xlc.path, "--check", file];
  const r = await exec("check", argv, { label: "xlc --check ct_failed.xl" });
  const n = r.output.split("\n").filter((l) => l.startsWith("error[E0783]")).length;
  if (r.code !== 1) return bad(`exit ${r.code}, want 1`, tail(r.output, 5));
  if (n !== 8) return bad(`${n} E0783 diagnostics, want 8`);
  return ok();
});

export function programCases(windows: boolean): E2eCase[] {
  return [
    ...HOST_PROGRAMS.map((row) => (windows && !row.windows ? skipCase(row.name, "not on Windows") : hostProgram(row))),
    lowerError,
    lazyLib,
    logRecord,
    ctStack,
    sourceDirectory,
  ];
}
