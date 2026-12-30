import { HarnessError } from "../../lib/errors";
import type { Xlc } from "../../lib/cmd";
import { DiagSuite, MirSuite, ProgramSuite, ProofSuite, SourceSuite, type Suite } from "../../testing";
import type { Toolchain } from "../../toolchain";

export const SUITE_NAMES = ["source", "proofs", "mir", "diag", "programs"] as const;
export type SuiteName = (typeof SUITE_NAMES)[number];

/** The suites to run, in the order of SUITE_NAMES. */
export function makeSuites(names: readonly string[], xlc: Xlc, toolchain: Toolchain, source: boolean, wasm = false): Suite[] {
  for (const n of names) {
    if (!SUITE_NAMES.includes(n as SuiteName)) throw new HarnessError(`unit: no suite ${n} (${SUITE_NAMES.join(", ")})`);
  }
  const make: Record<SuiteName, () => Suite> = {
    source: () => new SourceSuite(xlc, toolchain),
    proofs: () => new ProofSuite(xlc, toolchain),
    mir: () =>new MirSuite(xlc),
    diag: () => new DiagSuite(xlc),
    programs: () => new ProgramSuite(xlc, toolchain, { source, wasm }),
  };
  return SUITE_NAMES.filter((n) => names.includes(n)).map((n) => make[n]());
}
