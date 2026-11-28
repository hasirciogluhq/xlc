---
name: gortex-unit-body
description: "Work in the unit · body area — 5 symbols across 1 files (52% cohesion)"
---

# unit · body

5 symbols | 1 files | 52% cohesion

## When to Use

Use this skill when working on files in:
- `test/unit/moves_test.cpp`

## Key Files

| File | Symbols |
|------|---------|
| `test/unit/moves_test.cpp` | testNoFindingWhenOwnedAgain, body, testMoveOnSomePaths, testUseAfterMove, runMoveTests |

## Entry Points

- `test/unit/moves_test.cpp::testNoFindingWhenOwnedAgain`

## Connected Communities

- **unit +1 dirs · failures** (21 cross-edges)
- **unit · Lowered** (2 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-17")
explore(operation:"context", task:"understand unit · body", format:"gcx")
relations(operation:"usages", target:{symbol:"test/unit/moves_test.cpp::testNoFindingWhenOwnedAgain"}, format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
