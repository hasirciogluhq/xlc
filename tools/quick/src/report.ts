// A job as text for a reader, the same for the CLI and the MCP server.
import { ended, type Job, readOutput } from "./job";
import { dirs } from "./paths";

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

export function report(j: Job, tail = 1500): string {
  const time = seconds((j.endedAt ?? Date.now()) - j.startedAt);
  const head = `${j.state.toUpperCase()} ${j.action} in ${time} [job ${j.id}]`;
  if (!ended(j)) {
    const l = j.live;
    const last = readOutput(j.id, { max: tail }).text.trim();
    return [
      head,
      `step: ${j.step ?? "-"}`,
      l && `program: ${l.label}, pid ${l.pid}, ran ${seconds(l.runMs)}, CPU ${seconds(l.cpuMs)}, ${l.rssMb} MB, ${l.outputBytes} bytes printed, idle for ${seconds(l.idleMs)}`,
      last && `last output:\n${last}`,
      `It goes on by itself: job_status waits for it, job_log follows it, job_stop ends it.`,
    ].filter(Boolean).join("\n");
  }
  return [
    head,
    j.result?.summary ?? j.error ?? "",
    j.result?.data !== undefined && show(j.result.data),
    j.state !== "ok" && `logs: ${dirs.logs}/${j.id}`,
  ].filter(Boolean).join("\n");
}

/** JSON with one line per list entry; long texts are set apart so that their lines can be read. */
function show(data: unknown): string {
  const texts: string[] = [];
  const flat = JSON.parse(JSON.stringify(data, (k, v) => {
    if (typeof v !== "string" || !v.includes("\n")) return v;
    texts.push(`--- ${k || "text"} [${texts.length + 1}]\n${v.trimEnd()}`);
    return `see [${texts.length}]`;
  }));
  const value = (v: unknown) =>
    Array.isArray(v) && v.some((x) => typeof x === "object") ? v.map((x) => `\n  ${JSON.stringify(x)}`).join("") : ` ${typeof v === "string" ? v : JSON.stringify(v)}`;
  return [...Object.entries(flat).filter(([, v]) => v !== "").map(([k, v]) => `${k}:${value(v)}`), ...texts].join("\n");
}
