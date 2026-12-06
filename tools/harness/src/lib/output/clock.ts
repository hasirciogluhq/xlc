// The clock at the start of every line the harness prints: `[HH:MM:SS.mmm +M:SS.mmm] `, the wall
// clock and the time since the command started (`+H:MM:SS.mmm` past an hour). A harness started
// by another one counts from the start of the first: HARNESS_T0 carries it (epoch milliseconds)
// to every process the harness starts.

const inherited = Number(Bun.env.HARNESS_T0);
const t0 = Number.isFinite(inherited) && inherited > 0 ? inherited : Date.now();
process.env.HARNESS_T0 = String(t0);

const pad = (n: number, width = 2): string => String(n).padStart(width, "0");

/** `HH:MM:SS.mmm` of a local time. */
function wall(d: Date): string {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}

/** `M:SS.mmm`, or `H:MM:SS.mmm` from an hour on. */
function elapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms));
  const h = Math.floor(total / 3_600_000);
  const m = Math.floor(total / 60_000) % 60;
  const s = Math.floor(total / 1000) % 60;
  const frac = `${pad(s)}.${pad(total % 1000, 3)}`;
  return h > 0 ? `${h}:${pad(m)}:${frac}` : `${m}:${frac}`;
}

/** The stamp of this moment, with its brackets. */
export function stamp(): string {
  const now = Date.now();
  return `[${wall(new Date(now))} +${elapsed(now - t0)}]`;
}

/** A line that already starts with a stamp, as a harness run by this one prints it. */
export const STAMPED = /^\[\d\d:\d\d:\d\d\.\d{3} \+(\d+:)?\d+:\d\d\.\d{3}\]/;
