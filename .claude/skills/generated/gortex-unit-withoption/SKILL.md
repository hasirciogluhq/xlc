---
name: gortex-unit-withoption
description: "Work in the unit · withOption area — 10 symbols across 1 files (46% cohesion)"
---

# unit · withOption

10 symbols | 1 files | 46% cohesion

## When to Use

Use this skill when working on files in:
- `test/unit/iterators_test.cpp`

## Key Files

| File | Symbols |
|------|---------|
| `test/unit/iterators_test.cpp` | testClassIterators, countOfIter, testIterAndNextRestartEveryLoop, withOption, testGenericIterableLikeAVec, ... |

## Entry Points

- `test/unit/iterators_test.cpp::runIteratorTests`
- `test/unit/iterators_test.cpp::testIterationWarnings`

## Connected Communities

- **unit +1 dirs · failures** (22 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-12")
explore(operation:"context", task:"understand unit · withOption", format:"gcx")
relations(operation:"usages", target:{symbol:"test/unit/iterators_test.cpp::runIteratorTests"}, format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
