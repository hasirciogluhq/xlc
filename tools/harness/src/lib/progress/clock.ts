// Spans of time in the progress lines. The clock at the start of every line is lib/output's.

const two = (n: number): string => String(n).padStart(2, "0");

/** `0:56`, `12:05`, `1:02:03`: a span of time in whole seconds. */
export function span(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}
