---
name: gortex-xlang-lang-1-dirs-tokenkind
description: "Work in the xlang/lang +1 dirs · TokenKind area — 4 symbols across 2 files (41% cohesion)"
---

# xlang/lang +1 dirs · TokenKind

4 symbols | 2 files | 41% cohesion

## When to Use

Use this skill when working on files in:
- `include/xlang/lang/lexer.h`
- `test/unit/main.cpp`

## Key Files

| File | Symbols |
|------|---------|
| `include/xlang/lang/lexer.h` | Token, TokenKind |
| `test/unit/main.cpp` | testByteLiteralLexing, testLexer |

## Entry Points

- `test/unit/main.cpp::testLexer`

## Connected Communities

- **unit +1 dirs · failures** (15 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-14")
explore(operation:"context", task:"understand xlang/lang +1 dirs · TokenKind", format:"gcx")
relations(operation:"usages", target:{symbol:"test/unit/main.cpp::testLexer"}, format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
