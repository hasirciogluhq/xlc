// The build modes of the benches: what each mode means to the tool of each language.

export const MODES = ["release", "o2", "debug"] as const;
export type Mode = (typeof MODES)[number];

/**
 * The flags of a mode, without the output and the source. Debug is what each language's own debug
 * build does: no optimization, debug info, and in Rust the overflow checks. Go has no levels: it
 * optimizes unless -N and -l forbid it, in the packages of its library too.
 */
export const MODE_FLAGS: Record<Mode, Record<"xl" | "rs" | "go" | "c" | "cpp", readonly string[]>> = {
  release: { xl: ["-O3"], rs: ["-C", "opt-level=3"], go: [], c: ["-O3"], cpp: ["-O3"] },
  o2: { xl: ["-O2"], rs: ["-C", "opt-level=2"], go: [], c: ["-O2"], cpp: ["-O2"] },
  debug: { xl: ["-O0", "-g"], rs: ["-C", "opt-level=0", "-g"], go: ["-gcflags=all=-N -l"], c: ["-O0", "-g"], cpp: ["-O0", "-g"] },
};

/** The flags of a mode as one line for a reader. */
export function modeText(mode: Mode): string {
  const f = MODE_FLAGS[mode];
  const go = f.go.length ? `go build ${f.go.join(" ")}` : "go build (it has no levels)";
  return `${mode} builds: xlc ${f.xl.join(" ")}, rustc ${f.rs.join(" ")}, ${go}, C and C++ ${f.c.join(" ")}; Python has no build`;
}
