// One std program built twice, the stdlib and the program each in another directory: the objects are the
// same bytes for the three object formats at -O0 and -O3, and hold no path of either (test/e2e/std_paths.xl).
import { copyFile, cp } from "node:fs/promises";
import { join } from "pathe";
import { readBytes } from "../../../lib/fs";
import { bad, type E2eCase, ok, single } from "../check";
import { runProgram } from "../env";

const TARGETS = ["aarch64-apple-darwin", "x86_64-unknown-linux-gnu", "x86_64-pc-windows-msvc"];

const sameBytes = single("paths/std", async (env) => {
  if (!env.std) return { kind: "skip", why: "no stdlib (XLANG_STD; run through `harness e2e`)" };
  const places = await Promise.all(
    ["one", "other/deeper"].map(async (place) => {
      const dir = await env.dir(`stdpaths/${place}`);
      const std = join(dir, "std");
      await cp(env.std!, std, { recursive: true });
      const main = join(dir, "std_paths.xl");
      await copyFile(env.src("std_paths.xl"), main);
      return { dir, main, flags: ["-M", `std=${std}`, "--import", "std", "-DfeatureDefaultAllocator=true"] };
    }),
  );
  for (const target of TARGETS) {
    for (const level of ["-O0", "-O3"]) {
      const objects: Buffer[] = [];
      for (const p of places) {
        const out = join(p.dir, "p.o");
        const b = await env.build([p.main, ...p.flags, level, "--emit", "obj", "--target", target, "-o", out]);
        if (b.code !== 0) return bad(`build for ${target} ${level}`, b.output);
        const bytes = Buffer.from(await readBytes(out));
        if (bytes.includes("stdpaths")) return bad(`${target} ${level}: the object holds a path of the build`);
        objects.push(bytes);
      }
      if (!objects[0]!.equals(objects[1]!)) return bad(`${target} ${level}: the two directories give other bytes`);
    }
  }
  const out = join(places[0]!.dir, `p${env.exe}`);
  const b = await env.build([places[0]!.main, ...places[0]!.flags, "-o", out]);
  if (b.code !== 0) return bad("build", b.output);
  const r = await runProgram([out]);
  if (r.code !== 134) return bad(`exit ${r.code}, want 134`, r.output);
  const lacks = ["(std/collections/vec.xl:", "(std_paths.xl:"].find((text) => !r.output.includes(text));
  return lacks ? bad(`the stack lacks '${lacks}'`, r.output) : ok();
});

export const pathCases = (): E2eCase[] => [sameBytes];
