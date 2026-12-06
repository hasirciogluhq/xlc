import { relative } from "pathe";
import { exists, glob } from "../../../lib/fs";
import { repo } from "../../../lib/paths";

/** A bench program, bench/GROUP/NAME.xl, and its Rust twin NAME.rs when there is one. */
export interface BenchProgram {
  /** GROUP/NAME: the path under bench/ without the extension. */
  name: string;
  xl: string;
  rs?: string;
}

/** Every bench/**\/*.xl but bench/lib, which holds the code the programs share. */
export async function discoverPrograms(patterns: readonly string[]): Promise<BenchProgram[]> {
  const dir = repo.path("bench");
  const named = (await glob(dir, "**/*.xl"))
    .map((xl) => ({ xl, name: relative(dir, xl).replace(/\.xl$/, "") }))
    .filter(({ name }) => !name.startsWith("lib/"))
    .filter(({ name }) => patterns.length === 0 || patterns.some((p) => name.includes(p)));
  return Promise.all(
    named.map(async ({ xl, name }) => {
      const rs = xl.replace(/\.xl$/, ".rs");
      return { name, xl, rs: (await exists(rs)) ? rs : undefined };
    }),
  );
}
