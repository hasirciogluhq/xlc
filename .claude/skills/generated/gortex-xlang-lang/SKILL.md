---
name: gortex-xlang-lang
description: "Work in the xlang/lang area — 24 symbols across 1 files (100% cohesion)"
---

# xlang/lang

24 symbols | 1 files | 100% cohesion

## When to Use

Use this skill when working on files in:
- `include/xlang/lang/parser_c.h`

## Key Files

| File | Symbols |
|------|---------|
| `include/xlang/lang/parser_c.h` | XlcParseResult, XpErr, XpMacroParam, XpType, XpField, ... |

## How to Explore

```
analyze(operation:"communities", id:"community-1")
explore(operation:"context", task:"understand xlang/lang", format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
