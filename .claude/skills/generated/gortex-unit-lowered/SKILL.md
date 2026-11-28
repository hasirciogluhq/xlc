---
name: gortex-unit-lowered
description: "Work in the unit · Lowered area — 12 symbols across 4 files (41% cohesion)"
---

# unit · Lowered

12 symbols | 4 files | 41% cohesion

## When to Use

Use this skill when working on files in:
- `test/unit/drops_test.cpp`
- `test/unit/lowered.h`
- `test/unit/moves_test.cpp`
- `test/unit/returns_test.cpp`

## Key Files

| File | Symbols |
|------|---------|
| `test/unit/drops_test.cpp` | testStaticDropThatSkipsADerivedDropIsAnError, testDroppableTupleInPlainPlaces |
| `test/unit/lowered.h` | Lowered |
| `test/unit/moves_test.cpp` | testImplSelfByValueThroughPointer, testCopiesAreNotMoves |
| `test/unit/returns_test.cpp` | runReturnTests, testNeverIsOnlyAReturnType, testNeverFunctionMustNotReachItsEnd, testValueFunctionMustReturnOnEveryPath, testVoidFunctionMayReturnEarly, ... |

## Entry Points

- `test/unit/returns_test.cpp::runReturnTests`

## Connected Communities

- **unit +1 dirs · failures** (39 cross-edges)
- **unit +1 dirs · DiagnosticEngine** (1 cross-edges)
- **unit +1 dirs · SourceManager** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-18")
explore(operation:"context", task:"understand unit · Lowered", format:"gcx")
relations(operation:"usages", target:{symbol:"test/unit/returns_test.cpp::runReturnTests"}, format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
