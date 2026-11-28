---
name: gortex-xlang-lang-3-dirs
description: "Work in the xlang/lang +3 dirs area — 30 symbols across 6 files (58% cohesion)"
---

# xlang/lang +3 dirs

30 symbols | 6 files | 58% cohesion

## When to Use

Use this skill when working on files in:
- `include/xlang/hir/hir.h`
- `include/xlang/lang/ast.h`
- `include/xlang/lang/types.h`
- `include/xlang/util/diagnostics.h`
- `test/unit/main.cpp`
- `test/unit/sema_test.cpp`

## Key Files

| File | Symbols |
|------|---------|
| `include/xlang/hir/hir.h` | StmtKind, Expr, Stmt, Kind |
| `include/xlang/lang/ast.h` | isComparison, FnDecl, BinaryOp |
| `include/xlang/lang/types.h` | TypeKind |
| `include/xlang/util/diagnostics.h` | errorCount |
| `test/unit/main.cpp` | Parsed, testDefineAndMacros, bodyOf, testIfConditionDoesNotTakeStructLiteral, testCastFollowedByComparison, ... |
| `test/unit/sema_test.cpp` | testMacros |

## Entry Points

- `test/unit/main.cpp::main`
- `test/unit/main.cpp::testPropagationBeforeOperandTokens`
- `test/unit/main.cpp::testCastFollowedByComparison`
- `test/unit/main.cpp::testSliceTypeAsArgument`
- `test/unit/main.cpp::testGenericArgsWithTupleAndFnTypes`

## Connected Communities

- **unit +1 dirs · failures** (115 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-15")
explore(operation:"context", task:"understand xlang/lang +3 dirs", format:"gcx")
relations(operation:"usages", target:{symbol:"test/unit/main.cpp::main"}, format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
