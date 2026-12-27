// What `--time-passes` prints: a line for each phase and each optimizer pass.

export interface PassTime {
  ms: number;
  /** The functions the pass changed; a phase has none. */
  changed?: number;
}

/** The lines by name, such as `opt/gvn`. */
export function readPasses(text: string): Map<string, PassTime> {
  const out = new Map<string, PassTime>();
  for (const m of text.matchAll(/^ {2}(\S+) +([\d.]+) ms(?: +\((\d+) bodies changed\))?$/gm)) {
    out.set(m[1]!, { ms: Number(m[2]), changed: m[3] === undefined ? undefined : Number(m[3]) });
  }
  return out;
}

/** The least time of each line over several builds. */
export function leastPasses(builds: readonly Map<string, PassTime>[]): Map<string, PassTime> {
  const out = new Map<string, PassTime>();
  for (const b of builds) for (const [name, p] of b) {
    const old = out.get(name);
    if (!old || p.ms < old.ms) out.set(name, p);
  }
  return out;
}
