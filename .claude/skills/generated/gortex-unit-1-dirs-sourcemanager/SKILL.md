---
name: gortex-unit-1-dirs-sourcemanager
description: "Work in the unit +1 dirs · SourceManager area — 18 symbols across 3 files (78% cohesion)"
---

# unit +1 dirs · SourceManager

18 symbols | 3 files | 78% cohesion

## When to Use

Use this skill when working on files in:
- `include/xlang/util/source.h`
- `test/unit/main.cpp`
- `test/unit/sema_test.cpp`

## Key Files

| File | Symbols |
|------|---------|
| `include/xlang/util/source.h` | path, ~SourceManager, SourceManager, loadFile, handle, ... |
| `test/unit/main.cpp` | Fixture |
| `test/unit/sema_test.cpp` | Run |

## Connected Communities

- **xlang/util** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-7")
explore(operation:"context", task:"understand unit +1 dirs · SourceManager", format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
