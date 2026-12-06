// Statistics of repeated measurements, through simple-statistics.
import { max, mean, median, min, standardDeviation } from "simple-statistics";

export interface Stats {
  n: number;
  min: number;
  max: number;
  mean: number;
  median: number;
  stddev: number;
}

export function stats(values: readonly number[]): Stats {
  if (values.length === 0) return { n: 0, min: 0, max: 0, mean: 0, median: 0, stddev: 0 };
  const v = [...values];
  return {
    n: v.length,
    min: min(v),
    max: max(v),
    mean: mean(v),
    median: median(v),
    stddev: v.length > 1 ? standardDeviation(v) : 0,
  };
}
