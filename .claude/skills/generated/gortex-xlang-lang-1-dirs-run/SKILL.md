---
name: gortex-xlang-lang-1-dirs-run
description: "Work in the xlang/lang +1 dirs · Run area — 13 symbols across 2 files (40% cohesion)"
---

# xlang/lang +1 dirs · Run

13 symbols | 2 files | 40% cohesion

## When to Use

Use this skill when working on files in:
- `include/xlang/lang/macro.h`
- `test/unit/sema_test.cpp`

## Key Files

| File | Symbols |
|------|---------|
| `include/xlang/lang/macro.h` | MacroTable |
| `test/unit/sema_test.cpp` | testConditionalInsideStructAndFunction, testSizeQueriesTakeSliceTypes, testMacroGeneratesItemsAndNested, runSemaTests, testAliasesResolve, ... |

## Entry Points

- `test/unit/sema_test.cpp::runSemaTests`

## Connected Communities

- **unit +1 dirs · failures** (28 cross-edges)
- **xlang/lang +3 dirs** (2 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-21")
explore(operation:"context", task:"understand xlang/lang +1 dirs · Run", format:"gcx")
relations(operation:"usages", target:{symbol:"test/unit/sema_test.cpp::runSemaTests"}, format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
