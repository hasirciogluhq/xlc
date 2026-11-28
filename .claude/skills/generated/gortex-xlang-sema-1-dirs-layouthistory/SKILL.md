---
name: gortex-xlang-sema-1-dirs-layouthistory
description: "Work in the xlang/sema +1 dirs · LayoutHistory area — 7 symbols across 2 files (65% cohesion)"
---

# xlang/sema +1 dirs · LayoutHistory

7 symbols | 2 files | 65% cohesion

## When to Use

Use this skill when working on files in:
- `include/xlang/sema/layout.h`
- `test/unit/sema_test.cpp`

## Key Files

| File | Symbols |
|------|---------|
| `include/xlang/sema/layout.h` | TypeLayout, LayoutHistory, records, LayoutRecord, FieldLayout |
| `test/unit/sema_test.cpp` | testLayoutHistoryRoundTrip, Analyzed |

## Connected Communities

- **unit +1 dirs · failures** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-20")
explore(operation:"context", task:"understand xlang/sema +1 dirs · LayoutHistory", format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
