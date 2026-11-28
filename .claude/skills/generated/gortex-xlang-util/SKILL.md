---
name: gortex-xlang-util
description: "Work in the xlang/util area — 15 symbols across 3 files (78% cohesion)"
---

# xlang/util

15 symbols | 3 files | 78% cohesion

## When to Use

Use this skill when working on files in:
- `include/xlang/util/diagnostics.h`
- `include/xlang/util/error.h`
- `include/xlang/util/util_c.h`

## Key Files

| File | Symbols |
|------|---------|
| `include/xlang/util/diagnostics.h` | addAllowScope, render, xbStr, configure, report, ... |
| `include/xlang/util/error.h` | XlangError, XlangError |
| `include/xlang/util/util_c.h` | XbNote, XbSpan, XbDiagnostic, XbLabel, XbOptions, ... |

## How to Explore

```
analyze(operation:"communities", id:"community-6")
explore(operation:"context", task:"understand xlang/util", format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
