// Section 3d on the host: `--emit=shared` of shared_init.xl. The loader runs its `@init` hook, so
// the host shared_init.c exits 7, and its exit runs the `@fini` hook too.
import { join } from "pathe";
import { bad, type E2eCase, ok, single } from "../check";
import { type E2eEnv, exec, runProgram } from "../env";

const sharedHost = (os: "macos" | "linux"): E2eCase =>
  single(`shared/${os}`, async (env) => {
    const dir = await env.dir("shared-host");
    const lib = join(dir, os === "linux" ? "libsi.so" : "libsi.dylib");
    const b = await env.build([env.src("shared_init.xl"), "--emit=shared", "-o", lib]);
    if (b.code !== 0) return bad("build", b.output);
    const host = join(dir, "si-host");
    const cc = Bun.env.CC || "cc";
    const c = await exec("link", [cc, "-o", host, env.src("shared_init.c"), `-L${dir}`, "-lsi", `-Wl,-rpath,${dir}`]);
    if (c.code !== 0) return bad("the C host does not link", c.output);
    // The C library's exit runs the library's `@fini` hook (DT_FINI; on macOS the hook
    // registered with __cxa_atexit at load), which writes "xlc e2e fini".
    const r = await runProgram([host]);
    if (r.code !== 7) return bad(`exit ${r.code}, want 7 (the @init hook did not run)`, r.output);
    if (!r.stdout.includes("xlc e2e fini")) return bad("the @fini hook did not run", r.output);
    return ok();
  });

export function hostSharedCases(env: E2eEnv): E2eCase[] {
  return env.os === "windows" ? [] : [sharedHost(env.os)];
}
