---
name: gortex-unit-1-dirs-failures
description: "Work in the unit +1 dirs · failures area — 105 symbols across 12 files (79% cohesion)"
---

# unit +1 dirs · failures

105 symbols | 12 files | 79% cohesion

## When to Use

Use this skill when working on files in:
- `include/xlang/util/diagnostics.h`
- `test/unit/check.h`
- `test/unit/closures_test.cpp`
- `test/unit/drops_test.cpp`
- `test/unit/iterators_test.cpp`
- `test/unit/lower_test.cpp`
- `test/unit/lowered.h`
- `test/unit/main.cpp`
- `test/unit/mir_test.cpp`
- `test/unit/operators_test.cpp`
- `test/unit/returns_test.cpp`
- `test/unit/sema_test.cpp`

## Key Files

| File | Symbols |
|------|---------|
| `include/xlang/util/diagnostics.h` | hasErrors |
| `test/unit/check.h` | CHECK_EQ, CHECK, failures |
| `test/unit/closures_test.cpp` | testParametersComeFromTheContext, testMoveCopiesTheValue, testNestedClosuresCaptureThroughEachOther, testTypedClosureIsAFunctionPointer, testUntypedClosureInAnOverloadedCall, ... |
| `test/unit/drops_test.cpp` | runDropTests, testPayloadSwitchOnAPlaceLends, testPayloadSwitchOnATemporaryDropsIt, testReprCVtableHasNoDropSlot, testTupleDropsItsElements, ... |
| `test/unit/iterators_test.cpp` | testIterationErrors, testGenericStructMethods, testStructMethodsAreFunctions, testOtherTypesKeepTheirOwnLoops, testUnknownMethodStillFails |
| `test/unit/lower_test.cpp` | Multi, countOf, testGenericPayloadEnums, runLowerTests, testCallsAndArity, ... |
| `test/unit/lowered.h` | Lowered |
| `test/unit/main.cpp` | testParsesFunctionsAndTypes, testDeclareRegisterAndModifiers, testClassInterfaceImplEnum |
| `test/unit/mir_test.cpp` | testCallsEndBlocks, testIfJoins, testLoopsAndJumps, testOperandsAreTemporaries, testShortCircuit, ... |
| `test/unit/operators_test.cpp` | testClassOperatorsAreMethods, testOperatorErrors, runOperatorTests, testGenericOperators, testComparisonsBorrowTheirOperands, ... |
| `test/unit/returns_test.cpp` | testNeverCallEndsThePath |
| `test/unit/sema_test.cpp` | testLayoutsMatchClang, testSemaErrors, testPreprocessorErrors |

## Entry Points

- `test/unit/lower_test.cpp::runLowerTests`
- `test/unit/lower_test.cpp::testGenericPayloadEnums`
- `test/unit/lower_test.cpp::testVariadicPacks`
- `test/unit/lower_test.cpp::testPayloadEnums`
- `test/unit/lower_test.cpp::testDroppableArraysAndNotes`

## Connected Communities

- **unit · Lowered** (17 cross-edges)
- **unit +1 dirs · DiagnosticEngine** (3 cross-edges)
- **xlang/lang +3 dirs** (3 cross-edges)
- **unit · withOption** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-13")
explore(operation:"context", task:"understand unit +1 dirs · failures", format:"gcx")
relations(operation:"usages", target:{symbol:"test/unit/lower_test.cpp::runLowerTests"}, format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
