// The tree and the tool itself: build, doctor, clean.
import { existsSync, readdirSync, rmSync, statSync } from "node:fs";
import { cpus, loadavg } from "node:os";
import { join } from "pathe";
import { z } from "zod";
import { compiler, HOST_X64 } from "../compiler";
import { ended, listJobs } from "../job";
import { dirs, logDir, root } from "../paths";
import { compilerSpec } from "../program";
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
  summary: "The state of this machine and of the tool: load, tools on PATH, the tree, running jobs, disk use of .mcp.",
  schema: {},
  async run(ctx) {
    const text = async (argv: string[]) => (await ctx.exec(argv, { quiet: true })).stdout.trimEnd();
    const tools = ["cxrun", "rustc", "go", "clang", "clang++", "python3", "objdump", "sample", "lldb", "git"];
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
    return { ok: true, summary: `load ${data.load} of ${data.cpus} CPUs, ${running.length} other jobs, ${data.disk} in .mcp`, data };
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
