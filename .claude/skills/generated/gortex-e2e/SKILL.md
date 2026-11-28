---
name: gortex-e2e
description: "Work in the e2e area — 11 symbols across 1 files (100% cohesion)"
---

# e2e

11 symbols | 1 files | 100% cohesion

## When to Use

Use this skill when working on files in:
- `test/e2e/c_abi.c`

## Key Files

| File | Symbols |
|------|---------|
| `test/e2e/c_abi.c` | xlMixed, c_abi_run, xlPair, xlSpill5, xlTri, ... |

## How to Explore

```
analyze(operation:"communities", id:"community-11")
explore(operation:"context", task:"understand e2e", format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
