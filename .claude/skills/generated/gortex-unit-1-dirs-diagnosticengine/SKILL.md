---
name: gortex-unit-1-dirs-diagnosticengine
description: "Work in the unit +1 dirs · DiagnosticEngine area — 37 symbols across 5 files (63% cohesion)"
---

# unit +1 dirs · DiagnosticEngine

37 symbols | 5 files | 63% cohesion

## When to Use

Use this skill when working on files in:
- `include/xlang/util/diagnostics.h`
- `include/xlang/util/util_c.h`
- `test/unit/main.cpp`
- `test/unit/sema_test.cpp`
- `test/unit/xl_lower_test.cpp`

## Key Files

| File | Symbols |
|------|---------|
| `include/xlang/util/diagnostics.h` | Note, renderJson, error, ~DiagnosticEngine, explain, ... |
| `include/xlang/util/util_c.h` | XbFlush |
| `test/unit/main.cpp` | testLexerErrors, testAttributesOnStatementsRegisterAllowScope, testErrorContextIsWiderAndGutterIsAligned, testTabsAndLongLines, numbered, ... |
| `test/unit/sema_test.cpp` | testDeclareLayoutWarningsAndHistory |
| `test/unit/xl_lower_test.cpp` | xlangDump |

## Entry Points

- `test/unit/main.cpp::testSuppressionAndDeny`

## Connected Communities

- **unit +1 dirs · failures** (47 cross-edges)
- **xlang/util** (11 cross-edges)
- **xlang/lang +3 dirs** (3 cross-edges)
- **unit +1 dirs · SourceManager** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-16")
explore(operation:"context", task:"understand unit +1 dirs · DiagnosticEngine", format:"gcx")
relations(operation:"usages", target:{symbol:"test/unit/main.cpp::testSuppressionAndDeny"}, format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
