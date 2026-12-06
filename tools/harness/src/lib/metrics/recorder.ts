import { cpuMs, type Usage } from "./usage";

/** One process the harness ran. */
export interface Sample extends Usage {
  label: string;
  code: number;
}

export interface Totals {
  processes: number;
  wallMs: number;
  userMs: number;
  systemMs: number;
  maxRss: number;
}

/** Every process of this run of the harness, for `--time`. */
export class Recorder {
  readonly #samples: Sample[] = [];

  record(sample: Sample): void {
    this.#samples.push(sample);
  }

  get samples(): readonly Sample[] {
    return this.#samples;
  }

  totals(): Totals {
    const t: Totals = { processes: 0, wallMs: 0, userMs: 0, systemMs: 0, maxRss: 0 };
    for (const s of this.#samples) {
      t.processes++;
      t.wallMs += s.wallMs;
      t.userMs += s.userMs;
      t.systemMs += s.systemMs;
      t.maxRss = Math.max(t.maxRss, s.maxRss);
    }
    return t;
  }

  /** The `n` processes with the most wall time. */
  slowest(n: number): Sample[] {
    return [...this.#samples].sort((a, b) => b.wallMs - a.wallMs).slice(0, n);
  }

  /** The `n` processes with the most CPU time. */
  busiest(n: number): Sample[] {
    return [...this.#samples].sort((a, b) => cpuMs(b) - cpuMs(a)).slice(0, n);
  }
}

export const recorder = new Recorder();
