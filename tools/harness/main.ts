#!/usr/bin/env bun
// harness: the build and test driver of the xlc repository (docs/harness.md).
//
//   bun tools/harness/main.ts <command> [arguments]     bun tools/harness/main.ts help
//
// src/cli        the command line: commands, options, help, --time
// src/commands   one folder per command; `action.ts` does the work, `index.ts` declares it
// src/testing    the test suites (mir, diag, programs, native, e2e) and their runner
// src/toolchain  the released xlc and the stdlib of toolchain.json, and the std unit
// src/lib        files, processes, external tools, output, metrics, parallel work
import { runCli } from "./src/cli";
import { commands } from "./src/commands";

process.exit(await runCli(commands, Bun.argv.slice(2)));
