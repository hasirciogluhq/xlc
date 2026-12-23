import { basename, dirname, relative } from "pathe";
import { exists, glob } from "../../../lib/fs";
import { repo } from "../../../lib/paths";

/**
 * A bench program: bench/GROUP/NAME/NAME.xl, with its twins NAME.rs, NAME.go, NAME.c, NAME.cpp and
 * NAME.py in the same folder when there are some (docs/bench.md).
 */
export interface BenchProgram {
  /** GROUP/NAME. */
  name: string;
  xl: string;
  rs?: string;
  go?: string;
  c?: string;
  cpp?: string;
  py?: string;
}

/**
 * Every bench program of the groups `groups` keeps whose GROUP/NAME holds one of the patterns
 * (every one without patterns). bench/lib holds the code the programs share and has no program.
 * A file NAME.xl in a folder of another name is not a program.
 */
export async function discoverPrograms(
  patterns: readonly string[],
  groups: (group: string) => boolean,
): Promise<BenchProgram[]> {
  const dir = repo.path("bench");
  const named = (await glob(dir, "*/*/*.xl"))
    .filter((xl) => basename(xl, ".xl") === basename(dirname(xl)))
    .map((xl) => ({ xl, name: relative(dir, dirname(xl)) }))
    .filter(({ name }) => {
      const group = name.split("/")[0]!;
      return group !== "lib" && groups(group);
    })
    .filter(({ name }) => patterns.length === 0 || patterns.some((p) => name.includes(p)));
  return Promise.all(
    named.map(async ({ xl, name }) => {
      const twin = async (ext: string) => {
        const f = xl.replace(/\.xl$/, ext);
        return (await exists(f)) ? f : undefined;
      };
      return { name, xl, rs: await twin(".rs"), go: await twin(".go"), c: await twin(".c"), cpp: await twin(".cpp"), py: await twin(".py") };
    }),
  );
}
