---
name: gortex-xlang-lang-1-dirs-configvalue
description: "Work in the xlang/lang +1 dirs · ConfigValue area — 5 symbols across 2 files (35% cohesion)"
---

# xlang/lang +1 dirs · ConfigValue

5 symbols | 2 files | 35% cohesion

## When to Use

Use this skill when working on files in:
- `include/xlang/lang/config.h`
- `test/unit/sema_test.cpp`

## Key Files

| File | Symbols |
|------|---------|
| `include/xlang/lang/config.h` | TargetInfo, ConfigValue, BuildConfig |
| `test/unit/sema_test.cpp` | testConfigParsing, testDefinesNestingAndDefined |

## Entry Points

- `test/unit/sema_test.cpp::testConfigParsing`

## Connected Communities

- **unit +1 dirs · failures** (14 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-19")
explore(operation:"context", task:"understand xlang/lang +1 dirs · ConfigValue", format:"gcx")
relations(operation:"usages", target:{symbol:"test/unit/sema_test.cpp::testConfigParsing"}, format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
