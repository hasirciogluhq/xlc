#!/usr/bin/env bun
// The MCP server xlc-quick: a gate to tools/quick and nothing else (docs/quick.md). Every check
// there is a tool here; each call starts a job that lives on without this server. stdout belongs
// to the protocol.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { actions } from "../quick/src/actions";
import { ended, type Job, listJobs, readOutput, startJob, stopJob, waitJob } from "../quick/src/job";
import { report } from "../quick/src/report";

const server = new McpServer(
  { name: "xlc-quick", version: "1.0.0" },
  {
    instructions:
      "Quick checks of the xlc compiler in this repository. They build the compiler from the tree by themselves and take one heavy step at a time. " +
      "Every call is a job: it answers when the job ends or after wait_s, and then goes on in the background (job_status, job_log, job_stop). " +
      "While editing use run, asm, check, unit with patterns, and prove for `@proof` and `ensures`; cross with [ref:HEAD, current] when the output must not change; selfhost or smoke only before a commit, never after a small edit. " +
      "After a change of an optimizer pass: dump with kind passes to see that it runs, bench_quick with programs [vec, sort10], and bench_compiler with passes for its cost. " +
      "Otherwise bench_quick, bench_langs (xl against Rust, Go, C, C++, Python) and bench_full only when a measurement is asked for.",
  },
);

const text = (s: string, isError = false) => ({ content: [{ type: "text" as const, text: s }], isError });
const answer = (j: Job) => text(report(j), ended(j) && j.state !== "ok");
const guard = async (body: () => Promise<ReturnType<typeof text>>) => {
  try {
    return await body();
  } catch (e) {
    return text((e as Error).message, true);
  }
};

const waitArg = (d: number) => z.number().min(0).max(600).default(d).describe("seconds to wait for the end; 0: return at once and let it run in the background");
const id = z.string().describe("the job id");

for (const a of actions) {
  server.registerTool(a.name, { description: a.summary, inputSchema: { ...a.schema, wait_s: waitArg(a.name === "bench_full" ? 0 : 90) } }, (args: Record<string, unknown>) =>
    guard(async () => {
      const { wait_s, ...rest } = args;
      return answer(await waitJob(startJob(a.name, rest), (wait_s as number) * 1000));
    }),
  );
}

server.registerTool(
  "job_status",
  { description: "The state of a job: its result when it ended, else its step, the program it runs (time, CPU, memory, how long it is idle) and its last output. wait_s waits for the end.", inputSchema: { id, wait_s: waitArg(0) } },
  ({ id, wait_s }) => guard(async () => answer(await waitJob(id, wait_s * 1000))),
);
server.registerTool(
  "job_log",
  {
    description: "The output of a job, also while it runs. To follow it, pass the `next` of the last call as from. grep keeps the lines a regular expression matches.",
    inputSchema: { id, from: z.number().int().min(0).optional(), max: z.number().int().min(100).max(50_000).default(6000), grep: z.string().optional() },
  },
  ({ id, ...o }) => guard(async () => {
    const r = readOutput(id, o);
    return text(`bytes ${r.from} to ${r.next} of ${r.size}, next ${r.next}\n${r.text}`);
  }),
);
server.registerTool("job_stop", { description: "Stop a job and every program it runs.", inputSchema: { id } }, ({ id }) => guard(async () => text(report(await stopJob(id)))));
server.registerTool(
  "job_list",
  { description: "The jobs, newest first: running, ended, stopped, or lost (its process is gone).", inputSchema: { limit: z.number().int().min(1).max(200).default(15) } },
  ({ limit }) => guard(async () => text(listJobs(limit).map((j) => `${j.state} ${j.id}: ${(j.result?.summary ?? j.step ?? j.error ?? "").split("\n")[0]}`).join("\n") || "no jobs")),
);

await server.connect(new StdioServerTransport());
