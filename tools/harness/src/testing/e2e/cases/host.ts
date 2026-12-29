// Host checks with outside parts: argv and the worker threads with the stdlib, `--crt` on Linux, the C convention with
// a C peer of the host's C compiler, and the C header.
import { join } from "pathe";
import { write } from "../../../lib/fs";
import { bad, type E2eCase, ok, single, skipCase } from "../check";
import { type E2eEnv, exec, isDir, runProgram } from "../env";

/**
 * std_args.xl is built with `--import std` and started with four arguments a shell must quote.
 * On Windows the stdlib's `register(args)` role splits GetCommandLineW; elsewhere the kernel
 * passes the vector.
 */
const stdArgs = single("std_args", async (env) => {
  if (!env.std || !(await isDir(env.std))) return { kind: "skip", why: "no stdlib (XLANG_STD; run through `harness e2e`)" };
  const dir = await env.dir("std_args");
  const bin = join(dir, `std_args${env.exe}`);
  const b = await env.build([env.src("std_args.xl"), "-M", `std=${env.std}`, "--import", "std", "-DfeatureDefaultAllocator=true", "-o", bin]);
  if (b.code !== 0) return bad("build", b.output);
  const r = await runProgram([bin, "a b", 'c"d', "é", "x\\y"], { env: { LC_ALL: "C.UTF-8" } });
  return r.code === 0 ? ok() : bad(`exit ${r.code}, want 0`, r.output);
});

/**
 * threads.xl starts the compiler's worker threads (src/util/parallel.xl) on this host and checks
 * that every index ran: on Windows x64 a worker once read its argument from the wrong register.
 */
const threads = single("threads", async (env) => {
  if (!env.std || !(await isDir(env.std))) return { kind: "skip", why: "no stdlib (XLANG_STD; run through `harness e2e`)" };
  const dir = await env.dir("threads");
  const bin = join(dir, `threads${env.exe}`);
  const b = await env.build([env.src("threads.xl"), "-M", `std=${env.std}`, "--import", "std", "-DfeatureDefaultAllocator=true", "-o", bin]);
  if (b.code !== 0) return bad("build", b.output);
  const r = await runProgram([bin]);
  return r.code === 0 ? ok() : bad(`exit ${r.code}, want 0`, r.output);
});

/**
 * `--progress=json` (docs/progress.md): every line of stderr is one JSON object, from `start` to
 * `finish`; every stage that starts ends; an error is an event too.
 */
const progress = single("progress", async (env) => {
  if (!env.std || !(await isDir(env.std))) return { kind: "skip", why: "no stdlib (XLANG_STD; run through `harness e2e`)" };
  const dir = await env.dir("progress");
  const bin = join(dir, `progress${env.exe}`);
  const flags = ["--progress=json", "-M", `std=${env.std}`, "--import", "std", "-DfeatureDefaultAllocator=true", "-o", bin];
  const b = await env.build([env.src("threads.xl"), ...flags]);
  if (b.code !== 0) return bad("build", b.output);
  type Event = { event: string; name?: string; stage?: string; done?: number; total?: number; ok?: boolean };
  const events = b.output.trim().split("\n").map((l) => JSON.parse(l) as Event);
  if (events[0]?.event !== "start") return bad("the first event is not `start`", b.output);
  const last = events.at(-1);
  if (last?.event !== "finish" || last.ok !== true) return bad("the last event is not a good `finish`", b.output);
  if (events.filter((e) => e.event === "package" && e.name === "std").length !== 1) return bad("not one `package` of std", b.output);
  if (events.some((e) => e.event === "progress" && (e.done ?? 0) > (e.total ?? 0))) return bad("more done than there is", b.output);
  const begun = events.filter((e) => e.event === "stage").map((e) => e.name);
  const ended = events.filter((e) => e.event === "stage-end").map((e) => e.name);
  const want = "load sema hir mir analysis opt codegen link";
  if (begun.join(" ") !== want || ended.join(" ") !== want) return bad(`stages ${begun.join(" ")}; ended ${ended.join(" ")}`, b.output);
  const f = await env.build([join(dir, "missing.xl"), ...flags]);
  const failed = f.output.trim().split("\n").map((l) => JSON.parse(l) as Event);
  if (f.code === 0 || !failed.some((e) => e.event === "error") || failed.at(-1)?.ok !== false) return bad("a missing file", f.output);
  return ok();
});

/**
 * `--crt` on a Linux host: xlc's own linker makes a dynamic program with the host's crt1.o,
 * crti.o, crtbegin.o, libc.so (a linker script on glibc), libgcc, crtend.o and crtn.o. exit.xl
 * exits 42 from `main`, called by the C library's `_start`; crt_cxx.xl adds C++ with libstdc++.
 */
const crtLinux = single("crt/linux", async (env) => {
  const dir = await env.dir("crt-linux");
  const bin = join(dir, "crt-exit");
  const b = await env.build([env.src("exit.xl"), "--crt=dynamic", "-o", bin]);
  if (b.code !== 0) return bad("build", b.output);
  const r = await runProgram([bin]);
  return r.code === 42 ? ok() : bad(`exit ${r.code}, want 42`, r.output);
});

const crtCxxLinux = single("crt_cxx/linux", async (env) => {
  const dir = await env.dir("crt_cxx-linux");
  const obj = join(dir, "crt_cxx.o");
  const c = await exec("peer", ["c++", "-O1", "-c", env.src("crt_cxx.cpp"), "-o", obj]);
  if (c.code !== 0) return bad("build", c.output);
  const bin = join(dir, "crt_cxx");
  const b = await env.build([env.src("crt_cxx.xl"), obj, "--crt=dynamic", "--allow", "W0301", "--link-arg", "-lstdc++", "-o", bin]);
  if (b.code !== 0) return bad("build", b.output);
  const r = await runProgram([bin]);
  return r.code === 42 ? ok() : bad(`exit ${r.code}, want 42`, r.output);
});

/**
 * thread_local.xl loads thread_local_lib.xl, a shared library, at run time, and starts threads of the OS: each one
 * has the first values of the thread-locals of both. Linux needs `--crt=dynamic` for dlopen and
 * pthread_create.
 */
const threadLocal = single("thread_local", async (env) => {
  const dir = await env.dir("thread_local");
  const ext = env.os === "windows" ? "dll" : env.os === "macos" ? "dylib" : "so";
  const lib = join(dir, `libthread_local.${ext}`);
  const l = await env.build([env.src("thread_local_lib.xl"), "--emit=shared", "-o", lib]);
  if (l.code !== 0) return bad("build the library", l.output);
  const bin = join(dir, `thread_local${env.exe}`);
  const crt = env.os === "linux" ? ["--crt=dynamic"] : [];
  const b = await env.build([env.src("thread_local.xl"), ...crt, "--allow", "W0301", `-Dlib="${lib.replaceAll("\\", "/")}"`, "-o", bin]);
  if (b.code !== 0) return bad("build", b.output);
  const r = await runProgram([bin]);
  return r.code === 0 ? ok() : bad(`exit ${r.code}, want 0`, r.output);
});

/** The C compiler of the host:clang-cl on Windows, `$CC` or `cc` elsewhere. */
export const hostCc = (env: E2eEnv): string => (env.os === "windows" ? "clang-cl" : Bun.env.CC || "cc");

/**
 * c_abi.xl and its C peer c_abi.c pass structs by value both ways; the peer is built by the host
 * C compiler without libc and linked into the program.
 */
const cAbi = single("c_abi", async (env) => {
  const dir = await env.dir("c_abi");
  const cc = hostCc(env);
  let peer: string;
  let c;
  if (env.os === "windows") {
    // The peer is built for the CPU xlc builds for by default (its own), which on Windows on Arm,
    // with the x86-64 xlc under emulation, is not clang-cl's default.
    let arch = "";
    const o = await env.build([env.src("object.xl"), "--emit=obj", "-o", join(dir, "host.o")]);
    if (o.code === 0 && env.has("llvm-readobj")) {
      const h = await exec("inspect", ["llvm-readobj", "--file-headers", join(dir, "host.o")]);
      arch = /^Arch:\s*(\S+)/m.exec(h.stdout.replace(/\r/g, ""))?.[1] ?? "";
    }
    peer = "c_abi_peer.obj";
    const target = arch ? [`--target=${arch}-pc-windows-msvc`] : [];
    c = await exec("peer", ["clang-cl", ...target, "-nologo", "-O2", "-GS-", "-Zl", "-c", `-Fo${peer}`, "--", env.src("c_abi.c")], { cwd: dir });
  } else {
    peer = "c_abi_peer.o";
    c = await exec("peer", [cc, "-O2", "-fPIC", "-fno-stack-protector", "-c", env.src("c_abi.c"), "-o", join(dir, peer)]);
  }
  if (c.code !== 0) return bad("C peer", c.output);
  const bin = join(dir, `c_abi${env.exe}`);
  const b = await env.build([env.src("c_abi.xl"), join(dir, peer), "--allow", "W0301", "-o", bin]);
  if (b.code !== 0) return bad("build", b.output);
  const r = await runProgram([bin]);
  return r.code === 0 ? ok() : bad(`call ${r.code} came back wrong (see c_abi.xl, c_abi.c)`, r.output);
});

/**
 * The header of header_layout.xl must compile as C and as C++: every struct in it asserts its xlang size,
 * so a `@packed` or `@align(N)` the header leaves out fails here.
 */
const headerLayout = single("header_layout", async (env) => {
  const dir = await env.dir("header_layout");
  const h = await env.build([env.src("header_layout.xl"), "--emit=header", "-o", join(dir, "header_layout.h")]);
  if (h.code !== 0) return bad("emit", h.output);
  await write(join(dir, "header_layout.c"), '#include "header_layout.h"\n');
  const languages = [
    { name: "C", cl: "-TC", cc: ["-x", "c", "-std=c11"] },
    { name: "C++", cl: "-TP", cc: ["-x", "c++", "-std=c++17"] },
  ];
  for (const { name, cl, cc } of languages) {
    const argv =
      env.os === "windows"
        ? ["clang-cl", "-nologo", "-Zs", cl, "header_layout.c"]
        : [hostCc(env), ...cc, "-fsyntax-only", "header_layout.c"];
    const c = await exec("compile", argv, { cwd: dir });
    if (c.code !== 0) return bad(`the ${name} compiler rejects it`, c.output);
  }
  return ok();
});

/** Section 2n: argv, threads and `--progress` with the stdlib, thread-locals in OS threads. */
export const stdArgsCases = (): E2eCase[] => [stdArgs, threads, progress, threadLocal];

/** Section 2o: `--crt` on Linux. */
export function linuxCrtCases(env: E2eEnv): E2eCase[] {
  if (env.os !== "linux") return [];
  return [crtLinux, env.has("c++") ? crtCxxLinux : skipCase("crt_cxx linux", "no c++")];
}

/** Section 2b, the host row. */
export function cAbiCases(env: E2eEnv): E2eCase[] {
  const cc = hostCc(env);
  return [env.has(cc) ? cAbi : skipCase("c_abi", `no C compiler (${cc})`)];
}

/** Section 2c. */
export function headerCases(env: E2eEnv): E2eCase[] {
  const cc = hostCc(env);
  return [env.has(cc) ? headerLayout : skipCase("header_layout", `no C compiler (${cc})`)];
}
