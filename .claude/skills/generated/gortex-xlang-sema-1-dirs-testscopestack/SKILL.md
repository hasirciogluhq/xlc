---
name: gortex-xlang-sema-1-dirs-testscopestack
description: "Work in the xlang/sema +1 dirs · testScopeStack area — 8 symbols across 2 files (60% cohesion)"
---

# xlang/sema +1 dirs · testScopeStack

8 symbols | 2 files | 60% cohesion

## When to Use

Use this skill when working on files in:
- `include/xlang/sema/scope.h`
- `test/unit/lower_test.cpp`

## Key Files

| File | Symbols |
|------|---------|
| `include/xlang/sema/scope.h` | ScopeEntry, depth, innermost, ScopeStack, ScopeKind, ... |
| `test/unit/lower_test.cpp` | testScopeStack |

## Entry Points

- `test/unit/lower_test.cpp::testScopeStack`

## Connected Communities

- **unit +1 dirs · failures** (7 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-4")
explore(operation:"context", task:"understand xlang/sema +1 dirs · testScopeStack", format:"gcx")
relations(operation:"usages", target:{symbol:"test/unit/lower_test.cpp::testScopeStack"}, format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
