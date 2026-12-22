#!/usr/bin/env bun
// quick: small, fast checks of the compiler (docs/quick.md).
//
//   bun tools/quick/main.ts help
//
// src/actions   one entry per check: its schema and what it does. The CLI and the MCP server
//               (tools/mcp) are both made from this list and hold no logic of their own
// src/job.ts    a check runs in a process of its own, a job, with its record and log on disk
// src/worker.ts that process: it starts programs, watches them and ends the ones that hang
import { runCli } from "./src/cli";
import { runWorker } from "./src/worker";

const args = Bun.argv.slice(2);
if (args[0] === "__job") await runWorker(args[1]!);
else process.exit(await runCli(args));
