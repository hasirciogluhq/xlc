---
name: gortex-xlang-lang-4-dirs
description: "Work in the xlang/lang +4 dirs area — 51 symbols across 10 files (67% cohesion)"
---

# xlang/lang +4 dirs

51 symbols | 10 files | 67% cohesion

## When to Use

Use this skill when working on files in:
- `include/xlang/hir/hir.h`
- `include/xlang/lang/ast.h`
- `include/xlang/lang/macro.h`
- `include/xlang/lang/types.h`
- `include/xlang/sema/conversion.h`
- `include/xlang/sema/sema.h`
- `include/xlang/util/diagnostics.h`
- `include/xlang/util/source.h`
- `test/unit/main.cpp`
- `test/unit/sema_test.cpp`

## Key Files

| File | Symbols |
|------|---------|
| `include/xlang/hir/hir.h` | InterfaceMethod, Global, Interface, Aggregate, Enum, ... |
| `include/xlang/lang/ast.h` | StructDecl, Expr, DefineMacroDecl, SwitchCase, MacroParam, ... |
| `include/xlang/lang/macro.h` | MacroDef |
| `include/xlang/lang/types.h` | Type |
| `include/xlang/sema/conversion.h` | ConversionResult, CommonTypeResult, ConversionStatus |
| `include/xlang/sema/sema.h` | ImportBinding |
| `include/xlang/util/diagnostics.h` | Label |
| `include/xlang/util/source.h` | Span |
| `test/unit/main.cpp` | testReExports, testImportForms |
| `test/unit/sema_test.cpp` | testConversionRules |

## Entry Points

- `test/unit/sema_test.cpp::testConversionRules`

## Connected Communities

- **unit +1 dirs · failures** (34 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-8")
explore(operation:"context", task:"understand xlang/lang +4 dirs", format:"gcx")
relations(operation:"usages", target:{symbol:"test/unit/sema_test.cpp::testConversionRules"}, format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
