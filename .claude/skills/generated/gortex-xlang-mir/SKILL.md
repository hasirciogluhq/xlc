---
name: gortex-xlang-mir
description: "Work in the xlang/mir area — 6 symbols across 1 files (100% cohesion)"
---

# xlang/mir

6 symbols | 1 files | 100% cohesion

## When to Use

Use this skill when working on files in:
- `include/xlang/mir/build.h`

## Key Files

| File | Symbols |
|------|---------|
| `include/xlang/mir/build.h` | handle, Module, Module, Module, Module, ... |

## How to Explore

```
analyze(operation:"communities", id:"community-2")
explore(operation:"context", task:"understand xlang/mir", format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
