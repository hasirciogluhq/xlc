// The tree and the tool itself: build, doctor, usage, clean.
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { cpus, loadavg } from "node:os";
import { join } from "pathe";
import { z } from "zod";
import { compiler, HOST_X64 } from "../compiler";
import { freeGb } from "../disk";
import { ended, listJobs, outputFile } from "../job";
import { dirs, logDir, root } from "../paths";
import { compilerSpec } from "../program";
import { usageOf } from "../usage";
import { define } from "./define";

export const build = define({
  name: "build",
  summary: "Build a compiler with the harness and return its path. The other checks build what they need by themselves; an unchanged tree is not built again.",
  schema: {
    compiler: compilerSpec.default("current"),
    cpu: z.enum(["arm64", "x64"]).default("arm64").describe("x64: a compiler that runs under Rosetta"),
  },
  positional: "compiler",
  async run(ctx, a) {
    const c = await compiler(ctx, a.compiler, a.cpu === "x64" ? HOST_X64 : undefined);
    return { ok: true, summary: `${c.path} (${c.what})`, data: { path: c.path, bytes: statSync(c.path).size } };
  },
});

export const doctor = define({
  name: "doctor",
  summary: "The state of this machine and of the tool: load, tools on PATH, the tree, running jobs, disk use of .mcp, free disk space.",
  schema: {},
  async run(ctx) {
    const text = async (argv: string[]) => (await ctx.exec(argv, { quiet: true })).stdout.trimEnd();
    const tools = ["kr","rustc", "go", "clang", "clang++", "python3", "objdump", "sample", "lldb", "git"];
    const missing = tools.filter((t) => !Bun.which(t));
    const load = loadavg()[0]!;
    const running = listJobs().filter((j) => !ended(j) && j.id !== ctx.job.id);
    const data = {
      load: Number(load.toFixed(1)),
      cpus: cpus().length,
      quietEnoughToMeasure: load < cpus().length / 2 && running.length === 0,
      missingTools: missing,
      head: await text(["git", "-C", root, "log", "-1", "--format=%h %s"]),
      changed: (await text(["git", "-C", root, "status", "--short"])).split("\n").filter(Boolean),
      running: running.map((j) => ({ id: j.id, state: j.state, step: j.step })),
      compilers: existsSync(dirs.compilers) ? readdirSync(dirs.compilers).filter((d) => !d.startsWith(".")) : [],
      disk: existsSync(dirs.state) ? (await text(["du", "-sh", dirs.state])).split("\t")[0] : "0",
    };
    const free = freeGb();
    return { ok: true, summary: `load ${data.load} of ${data.cpus} CPUs, ${running.length} other jobs, ${data.disk} in .mcp, ${free} GB of disk free`, data: { ...data, freeGb: free } };
  },
});

export const usage = define({
  name: "usage",
  summary: "How the past jobs of this tool were used: runs, failures, times and builds per check, and the common errors. Use it before the tools are changed, to see where time goes.",
  schema: {
    days: z.number().int().min(1).default(7).describe("the jobs started in this many days"),
  },
  async run(ctx, a) {
    const since = Date.now() - a.days * 86_400_000;
    const jobs = listJobs()
      .filter((j) => j.id !== ctx.job.id && j.startedAt >= since)
      .map((job) => ({ job, log: existsSync(outputFile(job.id)) ? readFileSync(outputFile(job.id), "utf8") : "" }));
    const data = usageOf(jobs);
    const runs = data.checks.reduce((n, c) => n + c.runs, 0);
    const total = data.checks.reduce((s, c) => s + c.total_s, 0);
    const top = data.checks[0];
    return { ok: true, summary: `${runs} jobs in ${a.days} days, ${total.toFixed(0)} s in total${top ? `, most in ${top.name} (${top.total_s} s)` : ""}`, data };
  },
});

export const clean = define({
  name: "clean",
  summary: "Remove the logs of ended jobs and the kept builds under .mcp. Nothing outside .mcp is touched.",
  schema: {
    keep_logs: z.number().int().min(0).default(20).describe("the newest jobs whose logs stay"),
    builds: z.boolean().default(false).describe("also remove the kept compilers and sources"),
  },
  run: (ctx, a) =>
    ctx.lock("heavy", () =>
      ctx.lock("cache", async () => {
        const jobs = listJobs();
        const live = new Set(jobs.filter((j) => !ended(j)).map((j) => j.id));
        const old = jobs.filter((j) => ended(j)).slice(a.keep_logs);
        for (const j of old) rmSync(logDir(j.id), { recursive: true, force: true });
        // Scratch folders of jobs that were killed, or that keep their files.
        for (const d of existsSync(dirs.jobs) ? readdirSync(dirs.jobs) : []) {
          if (!live.has(d)) rmSync(join(dirs.jobs, d), { recursive: true, force: true });
        }
        if (a.builds) for (const d of [dirs.compilers, dirs.refs]) rmSync(d, { recursive: true, force: true });
        return { ok: true, summary: `removed the logs of ${old.length} jobs${a.builds ? " and the builds" : ""}` };
      }),
    ),
});
