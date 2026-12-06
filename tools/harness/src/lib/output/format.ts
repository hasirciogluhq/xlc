// Numbers for people, through pretty-ms and pretty-bytes.
import prettyBytes from "pretty-bytes";
import prettyMs from "pretty-ms";

export const ms = (n: number): string =>
  n < 1000 ? `${Math.round(n)} ms` : prettyMs(n, { secondsDecimalDigits: 2, keepDecimalsOnWholeSeconds: true });

/** Milliseconds with two decimals below 10 ms, else as `ms`: for short in-program timings. */
export const fineMs = (n: number): string => (n < 10 ? `${n.toFixed(2)} ms` : ms(n));

export const bytes =(n: number): string => (n > 0 ? prettyBytes(n, { binary: true }) : "-");

export const ratio = (n: number): string => (Number.isFinite(n) ? `${n.toFixed(2)}x` : "-");

/** `median ± deviation`, in milliseconds. */
export const spread = (median: number, deviation: number): string =>
  deviation > 0 ? `${ms(median)} ± ${ms(deviation)}` : ms(median);
