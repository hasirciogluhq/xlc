import { basename } from "pathe";
import { exists, glob } from "../../../lib/fs";
import { repo } from "../../../lib/paths";

/** A bench program, test/bench/NAME.xl, and its Rust twin NAME.rs when there is one. */
export interface BenchProgram {
  name: string;
  xl: string;
  rs?: string;
}

export async function discoverPrograms(patterns: readonly string[]): Promise<BenchProgram[]> {
  const files = await glob(repo.path("test", "bench"), "*.xl");
  const picked = files.filter((f) => patterns.length === 0 || patterns.some((p) => basename(f).includes(p)));
  return Promise.all(
    picked.map(async (xl) => {
      const rs = xl.replace(/\.xl$/, ".rs");
      return { name: basename(xl, ".xl"), xl, rs: (await exists(rs)) ? rs : undefined };
    }),
  );
}
