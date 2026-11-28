---
name: gortex-xlang-sema
description: "Work in the xlang/sema area — 11 symbols across 3 files (64% cohesion)"
---

# xlang/sema

11 symbols | 3 files | 64% cohesion

## When to Use

Use this skill when working on files in:
- `include/xlang/sema/compilation.h`
- `include/xlang/sema/scope.h`
- `include/xlang/sema/sema.h`

## Key Files

| File | Symbols |
|------|---------|
| `include/xlang/sema/compilation.h` | Export, ModuleInfo, root, rootSema, Compilation, ... |
| `include/xlang/sema/scope.h` | Sema |
| `include/xlang/sema/sema.h` | EntityRef |

## How to Explore

```
analyze(operation:"communities", id:"community-3")
explore(operation:"context", task:"understand xlang/sema", format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
