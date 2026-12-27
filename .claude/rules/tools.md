---
name: tools
description: Rules for changes of the harness, the quick checks and the MCP server.
paths:
  - "tools/**"
---

- `usage` MUST be read before a check is added or changed; a new option SHOULD replace a step that was done by hand
  three times or more.
- A change MUST pass `bun run typecheck` and `bun test tools`, and MUST update docs/quick.md or docs/harness.md.
- A check that measures MUST be tried once with the same compiler on both sides; it MUST report no change.
- What a tool writes to a cache MUST have a limit after which old files go.
- After a change of a check's options, the user MUST be told to reconnect the MCP server (`/mcp`); until then the CLI has
  the new options.
