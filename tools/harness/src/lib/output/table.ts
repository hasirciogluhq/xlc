// Tables, through cli-table3.
import Table from "cli-table3";
import { style } from "./style";

export interface TableSpec {
  head: string[];
  rows: string[][];
  /** The columns that hold numbers, aligned right. Default: every column but the first. */
  numeric?: number[];
}

export function table({ head, rows, numeric }: TableSpec): string {
  const right = new Set(numeric ?? head.map((_, i) => i).slice(1));
  const t = new Table({
    head: head.map((h) => style().bold(h)),
    colAligns: head.map((_, i) => (right.has(i) ? "right" : "left")),
    style: { head: [], border: [], compact: true },
    chars: { mid: "", "left-mid": "", "mid-mid": "", "right-mid": "" },
  });
  t.push(...rows);
  return `${t.toString()}\n`;
}
