// The `--time` report: what the processes of one command cost.
import { fmt, table } from "../output";
import type { Recorder, Sample } from "./recorder";
import { cpuMs } from "./usage";

const row = (s: Sample): string[] => [
  s.label,
  fmt.ms(s.wallMs),
  fmt.ms(s.userMs),
  fmt.ms(s.systemMs),
  fmt.bytes(s.maxRss),
  String(s.code),
];

export function timeReport(recorder: Recorder, commandMs: number, top = 8): string {
  const t = recorder.totals();
  const cpu = t.userMs + t.systemMs;
  const lines = [
    "",
    `time: ${fmt.ms(commandMs)} wall, ${t.processes} processes`,
    `      CPU ${fmt.ms(cpu)} (user ${fmt.ms(t.userMs)}, system ${fmt.ms(t.systemMs)}), ` +
      `${fmt.ratio(commandMs > 0 ? cpu / commandMs : 0)} parallel, peak RSS ${fmt.bytes(t.maxRss)}`,
  ];
  if (t.processes === 0) return `${lines.join("\n")}\n`;
  const head = ["process", "wall", "user", "system", "peak RSS", "exit"];
  const slowest = recorder.slowest(top);
  const busiest = recorder.busiest(top).filter((s) => !slowest.includes(s) && cpuMs(s) > 0);
  return [
    lines.join("\n"),
    "",
    `slowest ${slowest.length}:`,
    table({ head, rows: slowest.map(row) }).trimEnd(),
    ...(busiest.length > 0 ? ["", "most CPU besides:", table({ head, rows: busiest.map(row) }).trimEnd()] : []),
    "",
  ].join("\n");
}
