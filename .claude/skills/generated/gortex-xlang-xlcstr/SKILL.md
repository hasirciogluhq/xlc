---
name: gortex-xlang-xlcstr
description: "Work in the xlang · XlcStr area — 6 symbols across 1 files (100% cohesion)"
---

# xlang · XlcStr

6 symbols | 1 files | 100% cohesion

## When to Use

Use this skill when working on files in:
- `include/xlang/backend_c.h`

## Key Files

| File | Symbols |
|------|---------|
| `include/xlang/backend_c.h` | XlcStrList, XlcConfig, XlcTarget, XlcIndexList, XlcModule, ... |

## How to Explore

```
analyze(operation:"communities", id:"community-0")
explore(operation:"context", task:"understand xlang · XlcStr", format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
