// Linux programs of every CPU from any host, run in Docker containers (natively or through an
// emulator, binfmt qemu). Each binary is the container's command itself: under OrbStack the
// first exec from a shell inside a fresh bind mount can fail with "not found". The rows of a
// platform Docker cannot run here are left out, not failed: a GitHub runner has no emulator
// unless the workflow installs one, and Windows runs no Linux containers.
import { basename, join } from "pathe";
import { bad, check, type E2eCase, ok, single, skipCase, skipLine, type Verdict } from "../check";
import type { Outcome } from "../../types";
import { type E2eEnv, exec } from "../env";

export const PLATFORMS = ["linux/arm64", "linux/arm/v7", "linux/amd64", "linux/386"] as const;

/** `docker run --rm --platform P -v DIR:/w IMAGE CMD`, the step `run`, under the image's lock. */
function dockerRun(env: E2eEnv, platform: string, dir: string, image: string, cmd: string) {
  return env.dockerImageRun("run", platform, image, ["-v", `${dir}:/w`, image, cmd], { label: `docker ${basename(cmd)}` });
}

/** A case that runs only when Docker runs containers of `platform`; else it prints nothing. */
function onPlatform(key: string, platform: string, run: (env: E2eEnv) => Promise<Outcome[]>): E2eCase {
  return { key, run: async (env) => ((await env.dockerRuns(platform)) ? run(env) : []) };
}

/**
 * `skip [e2e/docker] cannot run P containers here`, once per platform Docker cannot run, before
 * the first section that needs it.
 */
export function dockerProbeCases(): E2eCase[] {
  return PLATFORMS.map((platform) => ({
    key: `docker/${platform}`,
    run: async (env: E2eEnv) => ((await env.dockerRuns(platform)) ? [] : [skipLine("docker", `cannot run ${platform} containers here`)]),
  }));
}

interface CRow {
  target: string;
  triple: string;
  platform: string;
  cflags: string[];
}

const ARM_HARD = ["-mfloat-abi=hard", "-mfpu=vfpv3-d16", "-marm"];
const C_ROWS: readonly CRow[] = [
  { target: "aarch64-unknown-linux-gnu", triple: "aarch64-linux-gnu", platform: "linux/arm64", cflags: [] },
  { target: "armv7-unknown-linux-gnueabihf", triple: "armv7-linux-gnueabihf", platform: "linux/arm/v7", cflags: ARM_HARD },
  { target: "thumbv7-unknown-linux-gnueabihf", triple: "armv7-linux-gnueabihf", platform: "linux/arm/v7", cflags: ARM_HARD },
  { target: "x86_64-unknown-linux-gnu", triple: "x86_64-linux-gnu", platform: "linux/amd64", cflags: [] },
  { target: "i686-unknown-linux-gnu", triple: "i686-linux-gnu", platform: "linux/386", cflags: [] },
];

/** c_abi on Linux arm64 (AAPCS64), arm32 (AAPCS32 hard-float), x86-64 and i386: clang cross-builds the peer. */
function cAbiRow(row: CRow): E2eCase {
  return onPlatform(`c_abi/${row.target}`, row.platform, (env) =>
    single(`c_abi/${row.target}`, async () => {
      const dir = await env.dir(`cabi-${row.target}`);
      const peer = join(dir, "peer.o");
      const c = await exec("peer", [
        "clang", `--target=${row.triple}`, ...row.cflags, "-ffreestanding", "-fno-stack-protector", "-O2", "-c", env.src("c_abi.c"), "-o", peer,
      ]);
      if (c.code !== 0) return bad("C peer", c.output);
      const b = await env.build([env.src("c_abi.xl"), peer, "--allow", "W0301", "--target", row.target, "-o", join(dir, "c_abi")]);
      if (b.code !== 0) return bad("build", b.output);
      const r = await dockerRun(env, row.platform, dir, "busybox", "/w/c_abi");
      return r.code === 0 ? ok() : bad(`call ${r.code} came back wrong`, r.output);
    }).run(env),
  );
}

/** Section 2b, the Docker rows. */
export async function dockerCAbiCases(env: E2eEnv): Promise<E2eCase[]> {
  if (!(env.hasAll("clang", "docker") && (await env.dockerUsable()))) return [skipCase("c_abi linux", "needs clang and docker")];
  return C_ROWS.map(cAbiRow);
}

interface SharedRow extends CRow {
  loader: string;
}

const ARM_SO = ["-mfloat-abi=hard", "-marm"];
const SHARED_ROWS: readonly SharedRow[] = [
  { ...C_ROWS[0]!, loader: "/lib/ld-linux-aarch64.so.1" },
  { ...C_ROWS[1]!, cflags: ARM_SO, loader: "/lib/ld-linux-armhf.so.3" },
  { ...C_ROWS[2]!, cflags: ARM_SO, loader: "/lib/ld-linux-armhf.so.3" },
  { ...C_ROWS[3]!, loader: "/lib64/ld-linux-x86-64.so.2" },
  { ...C_ROWS[4]!, loader: "/lib/ld-linux.so.2" },
];

/** The `-m` emulation of ld.lld for a target; none for arm64. */
function emulation(target: string): string[] {
  if (target.startsWith("armv7") || target.startsWith("thumbv7")) return ["-m", "armelf_linux_eabi"];
  if (target.startsWith("i686")) return ["-m", "elf_i386"];
  if (target.startsWith("x86_64")) return ["-m", "elf_x86_64"];
  return [];
}

/**
 * Runs `cmd` in a glibc container of `platform`. busybox:glibc ships only the 32-bit loader for
 * amd64, so the x86-64 row uses debian:bookworm-slim (it has /lib64/ld-linux-x86-64.so.2).
 */
function glibcRun(env: E2eEnv, row: SharedRow, dir: string, cmd: string) {
  const image = row.target === "x86_64-unknown-linux-gnu" ? "debian:bookworm-slim" : "busybox:glibc";
  return dockerRun(env, row.platform, dir, image, cmd);
}

/** Builds every command in turn; the verdict of the first that fails, or null. */
async function steps(list: [string, string[]][], why: string): Promise<Verdict | null> {
  for (const [name, argv] of list) {
    const r = await exec(name, argv);
    if (r.code !== 0) return bad(why, r.output);
  }
  return null;
}

/**
 * `--emit=shared` of shared_init.xl on Linux, in a glibc container: the loader runs its `@init`
 * hook, so the host shared_init.c exits 7 (the host is built without a C library and leaves
 * through exit_group, so only `@init` is checked). arm32: the library is position independent
 * (pc-relative `movw`/`movt`) and marked hard-float (.ARM.attributes), or the armhf loader skips
 * it. Then two library objects in one shared library, and a library that loads an address
 * through its GOT.
 */
function sharedRow(row: SharedRow): E2eCase {
  return onPlatform(`shared/${row.target}`, row.platform, async (env) => {
    const xlc = env.xlc.path;
    const t = ["--target", row.target];
    const so = await env.dir(`so-${row.target}`);
    const tl = await env.dir(`tl-${row.target}`);
    const emu = emulation(row.target);

    let next = true;
    const shared = await check(`shared/${row.target}`, async () => {
      next = false;
      const b = await env.build([env.src("shared_init.xl"), "--emit=shared", ...t, "-o", join(so, "libsi.so")]);
      if (b.code !== 0) return bad("build", b.output);
      // The library's SONAME (libsi.so) is what the host needs, so /w/libsi.so is found through the rpath.
      const host = await steps(
        [
          ["peer", ["clang", `--target=${row.triple}`, ...row.cflags, "-DXL_NOLIBC", "-fPIE", "-O1", "-c", env.src("shared_init.c"), "-o", join(so, "host.o")]],
          ["link", ["ld.lld", "-pie", "-dynamic-linker", row.loader, "-rpath", "/w", "-o", join(so, "host"), join(so, "host.o"), join(so, "libsi.so")]],
        ],
        "the host does not link",
      );
      if (host) return host;
      next = true;
      const r = await glibcRun(env, row, so, "/w/host");
      return r.code === 7 ? ok() : bad(`exit ${r.code}, want 7`, r.output);
    });
    if (!next) return [shared];

    // two_libs_host.xl loads libtwo_libs.so, made of two_libs_a.xl and the object of
    // two_libs_b.xl: the loader must run the `@init` hooks of both objects (DT_INIT walks the
    // library's own hook table), and the library exports the functions of the added object. The
    // xlang host is linked dynamic and without a C library: its own `_start`, the platform's
    // loader, non-PIE (the i686 code keeps no GOT pointer in ebx for a PIC PLT).
    const two = await check(`two_libs-shared/${row.target}`, async () => {
      next = false;
      const v = await steps(
        [
          ["build", [xlc, env.src("two_libs_b.xl"), "--emit=obj", ...t, "-o", join(tl, "b.o")]],
          ["build", [xlc, env.src("two_libs_a.xl"), join(tl, "b.o"), "--emit=shared", "--allow", "W0301", ...t, "-o", join(tl, "libtwo_libs.so")]],
          ["build", [xlc, env.src("two_libs_host.xl"), "--emit=obj", ...t, "-o", join(tl, "host.o")]],
          ["link", ["ld.lld", ...emu, "-dynamic-linker", row.loader, "-rpath", "/w", "-o", join(tl, "host"), join(tl, "host.o"), join(tl, "libtwo_libs.so")]],
        ],
        "build",
      );
      if (v) return v;
      next = true;
      const r = await glibcRun(env, row, tl, "/w/host");
      return r.code === 0 ? ok() : bad(`exit ${r.code}, want 0`, r.output);
    });
    if (!next) return [shared, two];

    // got_lib.xl: libgot.so takes the address of `twoLibsB` of libtwo_libs.so, so it must load it
    // from its GOT slot (pc-relative, ld.lld refuses the library); got_host.xl calls it through
    // the address. i686 has no GOT access: call_lib.xl only calls it, through the stub of xlc's
    // own linker.
    const got = await check(`got-shared/${row.target}`, async () => {
      const lib = env.src(row.target.startsWith("i686") ? "call_lib.xl" : "got_lib.xl");
      const v = await steps(
        [
          ["build", [xlc, lib, "--emit=shared", ...t, "--link-arg", `-L${tl}`, "-o", join(tl, "libgot.so")]],
          ["build", [xlc, env.src("got_host.xl"), "--emit=obj", ...t, "-o", join(tl, "got_host.o")]],
          [
            "link",
            ["ld.lld", ...emu, "-dynamic-linker", row.loader, "-rpath", "/w", "-o", join(tl, "got_host"), join(tl, "got_host.o"), join(tl, "libgot.so"), join(tl, "libtwo_libs.so")],
          ],
        ],
        "build",
      );
      if (v) return v;
      const r = await glibcRun(env, row, tl, "/w/got_host");
      return r.code === 0 ? ok() : bad(`exit ${r.code}, want 0`, r.output);
    });
    return [shared, two, got];
  });
}

/** Section 3d, the Docker rows. */
export async function dockerSharedCases(env: E2eEnv): Promise<E2eCase[]> {
  if (!(env.hasAll("docker", "ld.lld", "clang") && (await env.dockerUsable()))) {
    return [skipCase("shared/linux-docker", "needs docker, clang and ld.lld")];
  }
  return SHARED_ROWS.map(sharedRow);
}

/** name, exit code, a text the output must hold, flags, the source under test/e2e when it is not `name`. */
type LinuxProgram = [name: string, code: number, want: string, flags: string[], source?: string];

const LINUX_PROGRAMS: readonly LinuxProgram[] = [
  ["exit", 42, "", []],
  ["write", 0, "xlc e2e write", []],
  ["syscall_literal", 0, "xlc e2e literal", []],
  ...["packs", "layout_attrs", "many_args", "atomics", "float_to_int64", "int64_to_float", "const_globals", "f32_ops", "init_hooks"].map(
    (n): [string, number, string, string[]] => [n, 0, "", []],
  ),
  ...["inline_asm", "try_leave", "try_panic", "entry_args", "layout_queries", "literal_bitnot", "asm_widths", "asm_clobbers"].map(
    (n): [string, number, string, string[]] => [n, 0, "", []],
  ),
  // The register allocator runs from -O1 up.
  ...["reg_locals", "reg_alloc", "isel_forms", "array_repeat", "aggregate_copy", "operand_forms", "arm32_operands", "switch_dispatch"].map(
    (n): [string, number, string, string[]] => [n, 0, "", ["-O2"]],
  ),
  // The locals a landing pad does not name are in registers, the ones it names are not.
  ["try_panic_o2", 0, "", ["-O2"], "try_panic"],
  ["backtrace", 0, "", []],
  ["backtrace_o2", 0, "", ["-O2"], "backtrace"],
  ["incremental", 42, "", ["--incremental"]],
];

const LINUX_TARGETS = [
  "aarch64-unknown-linux-gnu",
  "aarch64-unknown",
  "armv7-unknown-linux-gnueabihf",
  "armv7-unknown",
  "thumbv7-unknown-linux-gnueabihf",
  "x86_64-unknown-linux-gnu",
  "x86_64-unknown",
  "i686-unknown-linux-gnu",
  "i686-unknown",
] as const;

function platformOf(target: string): string {
  if (target.startsWith("armv7") || target.startsWith("thumbv7")) return "linux/arm/v7";
  if (target.startsWith("x86_64")) return "linux/amd64";
  if (target.startsWith("i686")) return "linux/386";
  return "linux/arm64";
}

/** One static program of a Linux or generic-OS target (own `_start`, raw syscalls, `ld.lld`). */
function linuxProgram(target: string, [name, code, want, flags, source = name]: LinuxProgram): E2eCase {
  const platform = platformOf(target);
  return onPlatform(`${target}/${name}`, platform, (env) =>
    single(`${target}/${name}`, async () => {
      const dir = await env.dir(`linux-${target}-${name}`);
      const bin = join(dir, `linux-${target}-${name}`);
      const b = await env.build([env.src(`${source}.xl`), ...flags, "--target", target, "-o", bin]);
      if (b.code !== 0) return bad("build", b.output);
      const r = await dockerRun(env, platform, dir, "busybox", `/w/${basename(bin)}`);
      if (r.code !== code) return bad(`exit ${r.code}, want ${code}`, r.output);
      if (want && !r.output.includes(want)) return bad(`stdout lacks '${want}'`, r.output);
      return ok();
    }).run(env),
  );
}

/**
 * two_libs.xl linked with two library objects of xlc: the `@init` hooks of every object must
 * run, not only those of the object whose `_xl_initAll` the linker kept. Then the same library
 * as an archive: two_libs_host.xl names it with `@library("two_libs")`, and xlc's own linker
 * finds libtwo_libs.a in the `-L` directory and links the members it needs, hooks included.
 */
function linuxTwoLibs(target: string): E2eCase {
  const platform = platformOf(target);
  return onPlatform(`${target}/two_libs`, platform, async (env) => {
    const xlc = env.xlc.path;
    const t = ["--target", target];
    const dir = await env.dir(`linux-two-libs-${target}`);
    let next = false;
    const two = await check(`${target}/two_libs`, async () => {
      const v = await steps(
        [
          ["build", [xlc, env.src("two_libs_a.xl"), "--emit=obj", "--allow", "W0301", ...t, "-o", join(dir, "a.o")]],
          ["build", [xlc, env.src("two_libs_b.xl"), "--emit=obj", ...t, "-o", join(dir, "b.o")]],
          ["build", [xlc, env.src("two_libs.xl"), join(dir, "a.o"), join(dir, "b.o"), "--allow", "W0301", ...t, "-o", join(dir, "two_libs")]],
        ],
        "build",
      );
      if (v) return v;
      next = true;
      const r = await dockerRun(env, platform, dir, "busybox", "/w/two_libs");
      return r.code === 0 ? ok() : bad(`exit ${r.code}, want 0`, r.output);
    });
    if (!next) return [two];
    const archive = await check(`${target}/archive_lib`, async () => {
      const ar = await env.dir(`linux-two-libs-${target}/ar`);
      const v = await steps(
        [
          ["build", [xlc, env.src("two_libs_a.xl"), join(dir, "b.o"), "--emit=static", "--allow", "W0301", ...t, "-o", join(ar, "libtwo_libs.a")]],
          ["build", [xlc, env.src("two_libs_host.xl"), ...t, "--link-arg", `-L${ar}`, "-o", join(dir, "ar_host")]],
        ],
        "build",
      );
      if (v) return v;
      const r = await dockerRun(env, platform, dir, "busybox", "/w/ar_host");
      return r.code === 0 ? ok() : bad(`exit ${r.code}, want 0`, r.output);
    });
    return [two, archive];
  });
}

/** Section 3b. */
export async function dockerProgramCases(env: E2eEnv): Promise<E2eCase[]> {
  if (!(env.has("docker") && (await env.dockerUsable()))) return [skipCase("linux-arm64", "no docker")];
  if (!env.has("ld.lld")) return [skipCase("linux-arm64", "no ld.lld")];
  return LINUX_TARGETS.flatMap((target) => [...LINUX_PROGRAMS.map((row) => linuxProgram(target, row)), linuxTwoLibs(target)]);
}

/** Whether any section of this run needs Docker containers. */
export async function dockerNeeded(env: E2eEnv): Promise<boolean> {
  if (!env.has("docker") || !(await env.dockerUsable())) return false;
  return env.has("clang") || env.has("ld.lld");
}
