// The digests of the compiler: stage 3 compiles src/main.xl with the stdlib for every target in
// COMPILER_TARGETS, and the SHA-256 of each object goes to a file, one "<target> <sha256>" per
// line in the order of COMPILER_TARGETS. CI compares the files of every runner (ci.yml, job
// consensus): the same tree must compile to the same bytes for a target whatever host, CPU and
// code generator lineage made the compiler (diverse double-compiling). The images that the linker of xlc writes for
// Windows follow, one "<target>/<file> <sha256>" per line, so they are compared across the hosts too.
import { dirname, join } from "pathe";
import { COMPILER_LEVEL, type Xlc } from "../../lib/cmd";
import { exists, mkdirs, remove, sha256File, tempDir, write } from "../../lib/fs";
import { repo } from "../../lib/paths";
import { orderedMap } from "../../lib/pool";
import { capture } from "../../lib/process";
import { type Check, head } from "../../lib/progress";
import { runCase } from "./case";

/** The targets the compiler itself is digested for: every target the tree builds for. */
export const COMPILER_TARGETS = [
  "aarch64-apple-darwin",
  "x86_64-apple-darwin",
  "aarch64-unknown-linux-gnu",
  "x86_64-unknown-linux-gnu",
  "i686-unknown-linux-gnu",
  "x86_64-pc-windows-msvc",
  "aarch64-pc-windows-msvc",
  "i686-pc-windows-msvc",
] as const;

/** One build: its files get a digest each, under the name of the target alone or with the file's. */
interface Build {
  target: string;
  args: readonly string[];
  out: string;
  digests: readonly { name: string; file: string }[];
}

/** The compiler for every target, then for Windows the compiler as a program and a DLL with its import library. */
export function builds(std: readonly string[]): Build[] {
  const main = [repo.path("src", "main.xl"), ...std, COMPILER_LEVEL];
  const image = (target: string, out: string, args: readonly string[], files: readonly string[]): Build => ({
    target, out, args, digests: files.map((file) => ({ name: `${target}/${file}`, file })),
  });
  const windows = COMPILER_TARGETS.filter((t) => t.includes("windows"));
  const dll = [repo.path("test", "e2e", "win_crt_dll.xl"), "-Ddll", "--emit=shared", "--crt=ucrt", "--link-arg", "/MANIFEST:EMBED", "--allow", "W0301"];
  return [
    ...COMPILER_TARGETS.map((target) => ({ target, args: [...main, "--emit", "obj"], out: "out.o", digests: [{ name: target, file: "out.o" }] })),
    ...windows.map((t) => image(t, "xlc.exe", main, ["xlc.exe"])),
    // The C runtime in a DLL is not there for i686.
    ...windows.filter((t) => !t.startsWith("i686")).map((t) => image(t, "crt.dll", dll, ["crt.dll", "crt.lib"])),
  ];
}

/** The check: the digests of stage 3's objects of the tree, written to `file`. */
export function digestsCheck(stage3: Xlc, std: readonly string[], file: string): Check {
  return {
    id: "selfhost/digests",
    title: "digests of the tree",
    parallel: true,
    async run(ctx) {
      const work = await tempDir("digests");
      const digests = new Map<string, string>();
      let done = 0;
      const all = builds(std);
      const names = all.flatMap((b) => b.digests.map((d) => d.name));
      ctx.progress(`0/${all.length}`);
      try {
        await orderedMap(all, ctx.jobs, async (b) => {
          const id = b.digests[0]!.name;
          await runCase(`selfhost/digests/${id}`, ctx, async () => {
            const dir = join(work, id.replace("/", "-"));
            await mkdirs(dir);
            // The libraries of a Visual Studio on the host would stand in for the tables of xlc.
            const r = await capture([stage3.path, ...b.args, "--target", b.target, "-o", b.out], { cwd: dir, label: `digest ${id}`, env: { LIB: "" } });
            const shas: string[] = [];
            for (const d of b.digests) {
              if (r.code !== 0 || !(await exists(join(dir, d.file)))) {
                return { ok: false, note: `stage 3 does not build ${d.file} for ${b.target}`, detail: head(r.output, 20) };
              }
              const sha = await sha256File(join(dir, d.file));
              digests.set(d.name, sha);
              shas.push(sha);
            }
            await remove(dir);
            return { ok: true, note: shas.join(" ") };
          });
          ctx.progress(`${++done}/${all.length}`);
        });
      } finally {
        await remove(work);
      }
      if (digests.size !== names.length) return { ok: false, note: "no digest of every build" };
      await mkdirs(dirname(file));
      await write(file, names.map((n) => `${n} ${digests.get(n)}\n`).join(""));
      return { ok: true, note: `the compiler for ${COMPILER_TARGETS.length} targets and ${names.length - COMPILER_TARGETS.length} files of Windows images, in ${repo.short(file)}` };
    },
  };
}
