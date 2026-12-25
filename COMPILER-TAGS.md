# Compiler comment tags

This file defines the tags that may appear as a doc comment (`///`) above a declaration in the
compiler source. Each tag is one grep handle, so a reader or a tool finds every place a fact is
recorded without reading the code.

Rule: a tag is written only where it is true and useful. A tag that is only decoration is an
error. When the code under a tag changes, the tag changes in the same edit.

Rule: one tag per line. The tag word starts the line, and a line that continues a tag repeats it.
A long tag is wrapped with the tag on every line, never with a bare `///` continuation, so grep
returns the whole tag and nothing is lost:

    /// @grammar `for init; cond; step { body }` (every part optional)
    /// @grammar `for x in e { body }`, `for x, i in e { body }`
    /// @grammar `for i in lo..hi { body }`, `for i in lo..=hi { body }`

This makes every tag collectable with one grep, with no state and no tool:

    grep -rn "@grammar" src/
    grep -rn "@invariant" src/
    grep -rn "@ownership" src/
    grep -rn "@errno" src/
    grep -rn "@layout" src/
    grep -rn "@abi" src/
    grep -rn "@spec" src/
    grep -rn "@todo" src/
    grep -rn "@cost" src/

The tag word is always lower case ASCII and always followed by one space, so `@todo` and
`@todos` are different tags and a tag is never a prefix of another by accident.
## @grammar

The syntax the parser function accepts, written in the language's own syntax, short, one form or
a family of forms per tag. Goes only on the parser function that accepts the form: the parser is
the one place that decides what is accepted. Never on a helper, on sema, on HIR or on codegen.

    /// @grammar `for i in lo..hi { body }`, `for x, i in s { body }`
    export fn parseFor(ps: *Parser) -> i32 {

When a form changes, its tag changes in the same edit. A new form without a tag is an incomplete
change.

## @comment

One line of plain explanation at a site where the code alone does not say what or why. It names
at the start what is being explained: a function name, a rule, a field, a stage (`codegen`,
`sema`, `lower`). It is the tag for a remark that is not a grammar form, not an invariant, not an
ownership fact and not a citation, so it does not invent a category that does not exist.

    /// @comment `parseCondition` sets `no_struct_` around the expression: in `if a == b {`
    /// @comment the `{` opens the block, never a struct literal.

Rules: one sentence, no history, no restatement of the signature. A @comment that is still needed
after the code is read once belongs in the declaration's doc comment instead.

## @invariant

A fact the code relies on and does not re-check, stated right above the code that keeps it. Says
what must stay true, and what breaks when it stops being true.

    /// @invariant `pos` is always at or before `count - 1`, so `cur()` never reads past
    /// @invariant the `End` token the lexer appends.
    fn cur(self) -> CToken { return self.tokens[self.pos] }

## @ownership

Who owns a heap value, who frees it, and who must not. Used where the types do not say it: raw
pointers that point into another node, views that outlive a call, handles that the caller keeps.

    /// @ownership the result is a view into `data`; the caller keeps `data` alive while it
    /// @ownership uses the result and frees nothing of it.
    fn sliceAt(data: str, at: usize, n: usize) -> str {

## @errno

The OS error that a call returns and what it means here. Used at a syscall, a library call or an
`errno` check, with the number and the behavior the code expects, never a guess.

    /// @errno `write` returns `-EPIPE` (32 on Linux) when the reader is gone; the caller treats
    /// it as a closed stream, not as a failure.

Only Linux, macOS and Windows values are recorded, each with its source.

## @layout

A struct or union layout that matters: offsets, padding, alignment, field order and why. Used
where a layout is part of a contract, not where `@repr(c)` already says it.

    /// @layout `XSpan` is five `u32`: `file`, `line`, `column`, `endLine`, `endColumn`.
    /// @layout It is copied by value everywhere, so no field may ever become a heap pointer.

## @abi

A calling convention, a register assignment or a symbol name that something outside the compiler
depends on: an entry point, a `register(role)` name, an exported symbol, a `--target` quirk.

    /// @abi The entry symbol is `_start` on ELF and `mainCRTStartup` on PE; a user symbol with
    /// either name is `E0726`.

## @spec

A citation for a rule the code implements: an RFC, a man page, a vendor document, a language
specification page. The URL, the section, and the one sentence being implemented.

    /// @spec https://www.rfc-editor.org/rfc/rfc3986#section-3.3 for the path grammar used below.

## @todo

A known gap with a reason and a boundary, not a wish. Names what is missing, why it is acceptable
now, and what would make it wrong later. Anything that is a real limitation of the language also
goes into xlang-docs/known-limitations.md.

    /// @todo Only the little-endian targets are handled; a big-endian target would need the
    /// @todo byte swap in `emitConstant`, so the target list is checked in `parseTarget`.

## @cost

A measured or clearly reasoned cost at a hot point: an allocation per call, a copy, a quadratic
loop. Says the size and what would fix it, so it is visible without a profiler.

    /// @cost One `String` per token: acceptable because a token is 24 bytes and a file has
    /// @cost a few thousand of them; a `str` view would remove it if it ever shows up.

## Adding a tag

A new tag is added to this file first, with its rule, its example and the reason it is a tag and
not a plain comment. Then the sites are tagged in the same change. Two tags never mean the same
thing.

## Collected view

Everything between the two markers is generated by `scripts/tags.sh sync` from the source, so it
is never edited by hand. The pre-commit hook runs the sync and stages this file when it changed,
which keeps the view in the same commit as the tag it came from.

<!-- BEGIN COLLECTED TAGS -->
<!-- written by scripts/tags.sh sync; every line below is a tag found in src/,
     grouped by tag and then by file. Do not edit inside the markers. -->

### @grammar (115)

```
src/lang/lexer/lexer.xl:53:/// @grammar the lexical forms are dispatched by first byte: `b'x'` byte literal, `r"x"` raw string,
src/lang/lexer/lexer.xl:54:/// @grammar identifier or keyword, number, string, `#directive`, then punctuation
src/lang/lexer/strings.xl:13:/// @grammar "text"
src/lang/lexer/strings.xl:47:/// @grammar r"text"
src/lang/lexer/strings.xl:48:/// @grammar r#"text"#
src/lang/lexer/strings.xl:75:/// @grammar """ NEWLINE lines NEWLINE """
src/lang/lexer/strings.xl:76:/// @grammar r""" NEWLINE lines NEWLINE """
src/lang/parser/expr.xl:64:/// @grammar `cond ? a : b` is right associative and the lowest precedence level
src/lang/parser/expr.xl:67:/// @grammar `unsafe e` covers the whole expression after it; `(unsafe a) + b` covers `a` alone
src/lang/parser/expr.xl:108:/// @grammar `a || b`, also with `||` at the start of the next line
src/lang/parser/expr.xl:118:/// @grammar `a && b`, also with `&&` at the start of the next line
src/lang/parser/expr.xl:128:/// @grammar `a == b`, `a != b`
src/lang/parser/expr.xl:138:/// @grammar `a < b`, `a <= b`, `a > b`, `a >= b`
src/lang/parser/expr.xl:152:/// @grammar `a + b`, `a - b`, `a | b`, `a ^ b`
src/lang/parser/expr.xl:167:/// @grammar `a * b`, `a / b`, `a % b`, `a & b`, `a << b`, `a >> b`
src/lang/parser/expr.xl:184:/// @grammar `e as T` binds tighter than every binary operator, so `a + b as i64` casts `b`
src/lang/parser/expr.xl:185:/// @grammar `castType` tells `parseType` that a `<` after a name may be a comparison
src/lang/parser/expr.xl:186:/// @grammar (`x as Idx < n`) rather than type arguments; `castTypeArgsAhead` decides
src/lang/parser/expr.xl:206:/// @grammar `-e`, `!e`, `~e`, `*e`, `&e`, `&mut e`, repeated (`--x`, `*&p`)
src/lang/parser/expr.xl:309:/// @grammar `Type { field: value, other }`, `Type { }`
src/lang/parser/expr.xl:363:/// @grammar `name!(raw tokens...)`, the arguments are not parsed
src/lang/parser/expr.xl:395:/// @grammar `case lo..hi`, `case lo..=hi`, `case E.A(p, q)` where `p` is a name, `_` or a pattern
src/lang/parser/expr.xl:557:/// @grammar `f(a, b)`, `a[i]`, `a[lo..hi]`, `a[lo..]`, `e.field`, `e<T>(...)`, `e!`, `e?`
src/lang/parser/expr.xl:558:/// @grammar `name!(args...)`, `in(reg) x` / `out("rax") y` / `inout(reg) z` as a call argument
src/lang/parser/expr.xl:559:/// @grammar `..pack` as a call argument, chained (`a.b(c)[d]?.e`)
src/lang/parser/expr.xl:560:/// @grammar a newline ends the chain unless a `(`/`[` is still open or the next line starts with
src/lang/parser/expr.xl:561:/// @grammar `.`: `list` / `.map(f)` / `.len()` on three lines is one expression
src/lang/parser/expr.xl:721:/// @grammar `fn(params) -> R { body }` as an expression
src/lang/parser/expr.xl:722:/// @grammar `unsafe fn(params) -> R { body }`: `unsafe` directly before the literal marks its body
src/lang/parser/expr.xl:746:/// @grammar `||`, `|a, b|`, `|a: T, b| -> R { body }`, `|x| expr`, `move |x| expr`
src/lang/parser/expr.xl:747:/// @grammar `move` is a keyword only directly in front of `|`, so `a | b` and `a || b` stay
src/lang/parser/expr.xl:748:/// @grammar operators
src/lang/parser/expr.xl:840:/// @grammar `forall i in lo..hi { cond }`, `exists i in lo..hi { cond }`, `..=` for an inclusive end
src/lang/parser/expr.xl:877:/// @grammar `123`, `1.5`, `"text"`, `b'x'`, `true`, `false`, `self`, `name`, `name::name`
src/lang/parser/expr.xl:878:/// @grammar `name<T, U>`, `(a)`, `(a, b)`, `[a, b]`, `[v; n]`, `new T`, `new(p) T`
src/lang/parser/expr.xl:879:/// @grammar `__builtin_asm(...)`
src/lang/parser/expr.xl:880:/// @grammar a name is a primary; the suffixes (`call`, `index`, `field`, `?`) are applied by
src/lang/parser/expr.xl:881:/// @grammar `parsePostfix`, so `a.b(c)` is not a single primary form
src/lang/parser/expr.xl:1013:/// @grammar `[a, b]`, `[v; n]`, `[a, b,]`, `[]`
src/lang/parser/expr.xl:1069:/// @grammar `new T { fields }`, `new T(args)`, `new(p) T { fields }`, `new(p) T(args)`
src/lang/parser/items.xl:90:/// @grammar `fn name<T>(params) -> R { body }`, `fn +(...)` and the other operator names
src/lang/parser/items.xl:91:/// @grammar `fn name: sig`, `global name: T = c`, `const name: T = c`
src/lang/parser/items.xl:92:/// @grammar `struct`, `class`, `interface`, `enum`, `impl`, `type Name = T`, `define`
src/lang/parser/items.xl:93:/// @grammar `import`, `export name from "m"`, `export *`, a module-level `name!(...)` call
src/lang/parser/items.xl:94:/// @grammar `@attribute` before any of them, `export` / `export(c)` / `@library` modifiers
src/lang/parser/items.xl:95:/// @grammar `unsafe fn`, `ghost fn`: the word directly in front of `fn`
src/lang/parser/items.xl:224:/// @grammar `export`, `export(c)`, `@library` and the other item modifiers before the keyword
src/lang/parser/items.xl:312:/// @grammar the parameters and the body of a function: `(a: T, b: U) -> R { body }`
src/lang/parser/items.xl:313:/// @grammar `(self)`, `(self: *T)`, a trailing `,` before `)` allowed
src/lang/parser/items.xl:407:/// @grammar `fn f(params) -> R requires cond ensures cond { body }`, each clause repeatable
src/lang/parser/items.xl:408:/// @grammar `old(e)` inside an `ensures` condition: the value of `e` on entry
src/lang/parser/items.xl:428:/// @grammar `+ - * / % & | ^ << >> == != < <= > >= ! ~ += -= *= /= %= &= |= ^= <<= >>= ++ -- [ ] [ ]= ( )`, as a function name
src/lang/parser/items.xl:429:/// @grammar `fn <<T>(params)`, `fn <<>(params)`: the name `<` and its type parameters
src/lang/parser/items.xl:584:/// @grammar `fn name(params) -> R { body }`, `fn name(params)`, `fn self.name(...)` in a member
src/lang/parser/items.xl:585:/// @grammar `unsafe fn name(params) -> R { body }`: `unsafe` directly before `fn`
src/lang/parser/items.xl:615:/// @grammar `fn name = fnType`
src/lang/parser/items.xl:641:/// @grammar `global name: T = expr`
src/lang/parser/items.xl:667:/// @grammar `const name: T = expr`
src/lang/parser/items.xl:694:/// @grammar `field: T`, `@attribute field: T`, member separated by `,` or a line break
src/lang/parser/items.xl:733:/// @grammar `struct Name { fields }`, `struct Name<T, U> { fields }`, `@repr(c) struct ...`
src/lang/parser/items.xl:782:/// @grammar `class Name [: Base] { members }`, `class Name<T> [: Base] { members }`
src/lang/parser/items.xl:783:/// @grammar `invariant cond` as a class member: tested on the return of each method but `drop`
src/lang/parser/items.xl:887:/// @grammar `static [unsafe] fn name(params) -> R { body }` in a class or an inherent `impl`
src/lang/parser/items.xl:907:/// @grammar `[virtual|override] [unsafe] fn name(params) -> R { body }`, `fn +(...)`, `fn [](...)`
src/lang/parser/items.xl:946:/// @grammar `interface Name { fn name(params) -> R }`, `interface Name : Base { ... }`
src/lang/parser/items.xl:1001:/// @grammar `impl T { fn +(...) ... }`, `impl<T> Box<T> { ... }`, `impl Iface for T { ... }`
src/lang/parser/items.xl:1155:/// @grammar `enum E: T { A, B = 3, C }`, `enum E { A, B }` (i32 implied)
src/lang/parser/items.xl:1484:/// @grammar `type Name = T`, `type Name<T, U> = T`
src/lang/parser/items.xl:1513:/// @grammar `define name = value` (a constant, also for the compiler's `-D`)
src/lang/parser/items.xl:1514:/// @grammar `macro name(a: expr, b: type, rest: expr...) { body }`, used as `name!(...)`; the
src/lang/parser/items.xl:1515:/// @grammar kinds are `expr`, `type`, `ident`, `block`, `items`, and only the last takes `...`
src/lang/parser/items.xl:1516:/// @grammar in a macro body: `rest...`, `for x in rest... { }`, `for x, i in rest... { }`
src/lang/parser/items.xl:1619:/// @grammar `name`, `name as alias`, separated by `,` while the line continues
src/lang/parser/items.xl:1658:/// @grammar `import "m"`, `import "m" as alias`, `import name from "m"`, `import * from "m"`
src/lang/parser/items.xl:1659:/// @grammar `import * as ns from "m"`, `from "m" import name, other as alias`
src/lang/parser/items.xl:1722:/// @grammar `export * from "m"`, `export * as ns from "m"`, `export * from "m" except a, b`
src/lang/parser/items.xl:1723:/// @grammar `export { a, b as c } from "m"`
src/lang/parser/items.xl:1801:/// @grammar a module-level `name!(...)` call, or a plain call, as an item
src/lang/parser/parser.xl:506:    /// @grammar `@name`, `@name(a, key = v, ...)` (`key` may be a keyword: `default = 1`), `@file(name(...))` at the top of a file
src/lang/parser/parser.xl:544:    /// @grammar the value of an attribute argument: an identifier or keyword, an integer literal or a string
src/lang/parser/parser.xl:571:    /// @grammar one or more `@attribute` lines before an item, a statement or a parameter
src/lang/parser/parser.xl:583:    /// @grammar `<T, U>` after a `fn`, `struct`, `class` or `interface` name, `<>` empty
src/lang/parser/parser.xl:584:    /// @grammar `<T: Iface, U: A + B<T>>`: the interfaces each type argument must implement
src/lang/parser/parser.xl:585:    /// @grammar `<F: fn(A) -> R>`: the signature a function or closure given as `F` must have
src/lang/parser/parser.xl:634:    /// @grammar `<A, B>` after a type name or an identifier in an expression, `>>` closing two levels
src/lang/parser/parser.xl:730:    /// @grammar `T<A, B>.name(args)`: a static function of an instance of a generic type
src/lang/parser/parser.xl:765:    /// @grammar the type after `->`, which may be `never` (the one place it may be written)
src/lang/parser/parser.xl:776:    /// @grammar `*T`, `[]T`, `[]mut T`, `[T; N]`, `(T,)`, `(A, B)`, `()`
src/lang/parser/parser.xl:777:    /// @grammar `fn(A) -> R`, `fn(A)`, `Name`, `a.b.Name`, `Name<T, U>`
src/lang/parser/parser.xl:778:    /// @grammar `*T` is written with a star, never a postfix form: the type grammar is prefix only
src/lang/parser/parser.xl:779:    /// @grammar `(T)` without the trailing comma is `T` in parentheses, not a one-element tuple
src/lang/parser/parser.xl:780:    /// @grammar `[T; N]` keeps N as an expression, parsed with `noStruct` cleared
src/lang/parser/parser.xl:781:    /// @grammar `never` is accepted here and rejected later with E0765 unless it is a return type
src/lang/parser/stmt.xl:58:/// @grammar `{ stmt; stmt }`
src/lang/parser/stmt.xl:135:/// @grammar `@attribute` applied to a statement, before any statement form
src/lang/parser/stmt.xl:153:/// @grammar `label: while ...`, `label: do ... while ...`, `label: for ...`
src/lang/parser/stmt.xl:154:/// @grammar `switch ...`, `if ...`, `while ...`, `do ... while ...`, `for ...`
src/lang/parser/stmt.xl:155:/// @grammar `return e`, `return`, `break [label]`, `continue [label]`, `defer stmt`
src/lang/parser/stmt.xl:156:/// @grammar `try { } catch e { }`, `unsafe { }`, `{ ... }`, `local ...`
src/lang/parser/stmt.xl:157:/// @grammar the simple statement: assignment, compound assignment, `++`, `--`, expression
src/lang/parser/stmt.xl:280:/// @grammar `local name`, `local name: T`, `local name := expr`
src/lang/parser/stmt.xl:281:/// @grammar `local name = expr`, `local name: T = expr`
src/lang/parser/stmt.xl:345:/// @grammar `target = v`, `target += v` (and the other compound assignments)
src/lang/parser/stmt.xl:346:/// @grammar `target++`, `target--`, `expr`
src/lang/parser/stmt.xl:423:/// @grammar `for init; cond; step { body }` (every part optional)
src/lang/parser/stmt.xl:424:/// @grammar `for x in e { body }`, `for x, i in e { body }`
src/lang/parser/stmt.xl:425:/// @grammar `for i in lo..hi { body }`, `for i in lo..=hi { body }`
src/lang/parser/stmt.xl:426:/// @grammar `for` header vs `for x in` is decided by `Ident` followed by `in` or `,` on the next
src/lang/parser/stmt.xl:427:/// @grammar token, so `for i in 0..n` and `for x, i in s` never reach the C-style form
src/lang/parser/stmt.xl:507:/// @grammar `for init; cond; step { body }` and the range/foreach forms share one rule so a
src/lang/parser/stmt.xl:508:/// @grammar `local` in the initializer behaves exactly as in statement position
src/lang/parser/stmt.xl:520:/// @grammar `switch v { case a, b { ... } default { ... } }`, `switch { case cond { } ... }`
src/lang/parser/stmt.xl:521:/// @grammar `case a, b` takes a list; `default` takes none, at most one arm
src/lang/parser/stmt.xl:606:/// @grammar `while cond invariant cond decreases e { body }`, the same after every `for` header;
src/lang/parser/stmt.xl:607:/// @grammar `invariant` repeatable, `decreases` once
```

### @comment (2)

```
src/util/collections/sparse.xl:38:    /// @comment `sparse` is not initialized: a stale entry is harmless, as `contains` checks it
src/util/collections/sparse.xl:39:    /// @comment against `dense`. Zeroing it would cost the O(u) the structure exists to avoid.
```

### @invariant (30)

```
src/lang/parser/expr.xl:65:/// @invariant `openTernaries` holds the token index of every `?` whose `:` is still owed, so
src/lang/parser/expr.xl:66:/// @invariant `ternaryColonAhead` can tell a ternary `?` from a propagating one
src/lang/parser/expr.xl:187:/// @invariant `castType` stays true for the whole target type and is cleared right after
src/lang/parser/expr.xl:207:/// @invariant `prefixOperand` and `prefixNlBase` are raised around the operand, so a
src/lang/parser/expr.xl:208:/// @invariant newline in front of a binary `&`/`*` ends the operand, not the next argument
src/lang/parser/expr.xl:562:/// @invariant `noStruct` is cleared inside `(` and `[` and restored on exit, so `{` in an
src/lang/parser/expr.xl:563:/// @invariant argument list is a struct literal even inside an `if` condition
src/lang/parser/expr.xl:749:/// @invariant a parameter type may be omitted only where the context names a `fn(...)` type; the
src/lang/parser/expr.xl:750:/// @invariant parser accepts the omission and lowering rejects an unknown one with E0770
src/lang/parser/expr.xl:1014:/// @invariant `noStruct` is cleared inside the brackets and restored on exit, so an element may
src/lang/parser/expr.xl:1015:/// @invariant be a struct literal
src/lang/parser/parser.xl:635:    /// @invariant inside `<...>` a nested `<` always opens type arguments, also in the type of a
src/lang/parser/parser.xl:636:    /// @invariant cast, so `castType` is cleared here and restored on exit
src/lang/parser/parser.xl:782:    /// @invariant `nlDepth` is raised around every bracket the rule consumes and lowered on every
src/lang/parser/parser.xl:783:    /// @invariant exit path, so a newline inside a type does not end the enclosing statement
src/lang/parser/stmt.xl:428:/// @invariant `noStruct` and `forHeader` are put back on every return path, including the
src/lang/parser/stmt.xl:429:/// @invariant two early returns of the range forms; the `for` header is not a struct context
src/lang/parser/stmt.xl:522:/// @invariant `nlDepth` is reset to 0 inside the body and restored on every exit, including
src/lang/parser/stmt.xl:523:/// @invariant the end-of-file error, so a raised depth never leaks past it
src/mir/model.xl:13:// @invariant MIR is built only from HIR and never refers back to it: names, type spellings,
src/mir/model.xl:428:    /// @invariant `declareCount` is never below the number of statements of the body whose
src/mir/model.xl:429:    /// @invariant `declares` is set: the builder counts each one, `clone` and the inliner carry
src/mir/model.xl:430:    /// @invariant the count, a pass that drops one leaves it high, and a body decoded from a unit
src/mir/model.xl:431:    /// @invariant has neither. W0772 (src/analysis/assigned.xl) skips a body whose count is 0.
src/util/collections/bitset.xl:12:// @invariant The bits past `nbits` in the last word are 0. Every operation keeps them 0, so
src/util/collections/bitset.xl:13:// @invariant `count`, `equals` and `isEmpty` read whole words.
src/util/collections/swiss.xl:24:// @invariant An empty slot is never inside a run of 8 or more non-empty slots that a probe may have
src/util/collections/swiss.xl:25:// @invariant passed: `erase` writes empty only when the non-empty run around the slot is shorter
src/util/collections/swiss.xl:26:// @invariant than a group, else a tombstone, so a lookup never stops short of its key.
src/util/sym.xl:10:// @invariant The arena is never freed and never moves: a `Sym` stays valid to the end of the
```

### @spec (59)

```
src/codegen/arm32/isel/asm.xl:20:// @spec https://developer.arm.com/documentation/ddi0406/latest (ARMv7-A, the A32 encodings)
src/codegen/arm32/isel/index.xl:15:// @spec https://developer.arm.com/documentation/ddi0406/latest
src/codegen/arm32/isel/system.xl:12:// @spec https://developer.arm.com/documentation/ddi0403/latest (ARMv7-M, B5.2)
src/codegen/arm64/encode/atomic.xl:6:// @spec https://developer.arm.com/documentation/ddi0487/latest (C6.2 CAS, LDADD, SWP, LDAR, STLR, LDAXR, STLXR, DMB)
src/codegen/arm64/encode/index.xl:470:/// @spec https://github.com/llvm/llvm-project/blob/main/llvm/lib/Target/AArch64/MCTargetDesc/AArch64AddressingModes.h
src/codegen/arm64/isel/asm.xl:29:// @spec https://developer.arm.com/documentation/ddi0602/latest (A64 instruction set)
src/codegen/arm64/isel/call.xl:26:// @spec https://github.com/apple-oss-distributions/xnu (bsd/dev/arm/systemcalls.c)
src/codegen/arm64/isel/conv.xl:20:// @spec https://developer.apple.com/documentation/xcode/writing-arm64-code-for-apple-platforms
src/codegen/arm64/isel/conv.xl:21:// @spec https://github.com/ARM-software/abi-aa/blob/main/aapcs64/aapcs64.rst
src/codegen/arm64/isel/emit.xl:10:// @spec https://developer.arm.com/documentation/ddi0487/latest (C6.2 LDR/STR immediate, unsigned offset, and register offset)
src/codegen/arm64/isel/expr.xl:29:// @spec https://developer.arm.com/documentation/ddi0487/latest (C1.2.4 condition codes, FCMP)
src/codegen/arm64/isel/index.xl:19:// @spec https://developer.arm.com/documentation/ddi0487/latest
src/codegen/arm64/isel/regs.xl:29:// @spec https://developer.apple.com/documentation/xcode/writing-arm64-code-for-apple-platforms
src/codegen/arm64/isel/regs.xl:30:// @spec https://github.com/ARM-software/abi-aa/blob/main/aapcs64/aapcs64.rst
src/codegen/arm64/isel/seh.xl:17:// @spec https://learn.microsoft.com/en-us/cpp/build/arm64-exception-handling (".xdata records")
src/codegen/arm64/isel/system.xl:15:// @spec https://developer.arm.com/documentation/ddi0602/latest (A64 instruction set)
src/codegen/arm64/isel/system.xl:16:// @spec https://developer.arm.com/documentation/ddi0601/latest (system registers)
src/codegen/arm64/isel/winunwind.xl:23:// @spec https://learn.microsoft.com/en-us/cpp/build/arm64-exception-handling ("Unwind codes"): one
src/codegen/common/codeview.xl:5:// @spec https://github.com/microsoft/microsoft-pdb (include/cvinfo.h)
src/codegen/common/codeview.xl:6:// @spec https://llvm.org/docs/PDB/CodeViewSymbols.html
src/codegen/common/early.xl:17:// @spec https://doi.org/10.1145/53990.53999
src/codegen/common/regalloc.xl:30:// @spec https://doi.org/10.1145/330249.330250
src/codegen/i686/isel/index.xl:14:// @spec https://www.intel.com/content/www/us/en/developer/articles/technical/intel-sdm.html
src/codegen/x86/asm/index.xl:37:// @spec https://www.felixcloutier.com/x86/ (the one-byte and two-byte opcode maps)
src/codegen/x86/asm/index.xl:38:// @spec https://www.intel.com/content/www/us/en/developer/articles/technical/intel-sdm.html (Vol. 2)
src/codegen/x86/asm/system.xl:16:// @spec https://www.felixcloutier.com/x86/ (one page for each instruction)
src/codegen/x86/asm/system.xl:91:/// @spec https://www.felixcloutier.com/x86/rdseed
src/codegen/x86/encode/vex.xl:3:// @spec Intel SDM vol. 2, 2.3 (the VEX prefix)
src/codegen/x86_64/isel/decode.xl:5:// @spec https://www.intel.com/content/www/us/en/developer/articles/technical/intel-sdm.html
src/codegen/x86_64/isel/index.xl:15:// @spec https://gitlab.com/x86-psABI/x86-64-ABI (SysV AMD64), Intel SDM vol. 2 (instruction set)
src/codegen/x86_64/isel/seh.xl:13:// @spec https://learn.microsoft.com/en-us/cpp/build/exception-handling-x64 ("Language-specific handler")
src/codegen/x86_64/isel/winunwind.xl:21:// @spec https://learn.microsoft.com/en-us/cpp/build/exception-handling-x64 ("struct UNWIND_INFO",
src/link/archive.xl:14:// @spec https://www.freebsd.org/cgi/man.cgi?query=ar&sektion=5 (ar(5): BSD and SVR4/GNU variants)
src/link/archive.xl:15:// @spec https://learn.microsoft.com/en-us/windows/win32/debug/pe-format#archive-library-file-format
src/link/cvrecords.xl:3:// @spec https://github.com/microsoft/microsoft-pdb (include/cvinfo.h)
src/link/cvrecords.xl:4:// @spec https://llvm.org/docs/PDB/CodeViewTypes.html
src/link/cvrecords.xl:5:// @spec https://llvm.org/docs/PDB/CodeViewSymbols.html
src/link/elf.xl:43:// @spec https://refspecs.linuxfoundation.org/elf/gabi4+/contents.html (headers, segments, groups)
src/link/elf.xl:630:    /// @spec https://refspecs.linuxfoundation.org/LSB_5.0.0/LSB-Core-generic/LSB-Core-generic/ehframechpt.html
src/link/macho.xl:40:// @spec https://github.com/apple-oss-distributions/xnu/blob/main/EXTERNAL_HEADERS/mach-o/loader.h
src/link/macho.xl:41:// @spec https://github.com/apple-oss-distributions/dyld/blob/main/include/mach-o/fixup-chains.h
src/link/macho.xl:42:// @spec https://github.com/apple-oss-distributions/xnu/blob/main/osfmk/kern/cs_blobs.h (code signature)
src/link/macho.xl:1461:    // @spec https://github.com/apple-oss-distributions/libunwind/blob/main/include/mach-o/compact_unwind_encoding.h
src/link/pdb.xl:3:// @spec https://llvm.org/docs/PDB/index.html (the MSF container and each stream)
src/link/pdb.xl:4:// @spec https://github.com/microsoft/microsoft-pdb
src/link/pdbtypes.xl:3:// @spec https://llvm.org/docs/PDB/TpiStream.html
src/link/pe.xl:39:// @spec https://learn.microsoft.com/en-us/windows/win32/debug/pe-format
src/link/reloc.xl:8:// @spec https://gitlab.com/x86-psABI/x86-64-ABI (x86-64 relocation types)
src/link/reloc.xl:9:// @spec https://refspecs.linuxfoundation.org/elf/abi386-4.pdf (i386 relocation types)
src/link/reloc.xl:10:// @spec https://github.com/ARM-software/abi-aa/blob/main/aaelf64/aaelf64.rst (AArch64 relocations)
src/link/reloc.xl:11:// @spec https://github.com/ARM-software/abi-aa/blob/main/aaelf32/aaelf32.rst (Arm relocations)
src/link/symbols.xl:6:// @spec https://refspecs.linuxfoundation.org/elf/gabi4+/ch4.symtab.html (ELF symbol table)
src/link/symbols.xl:7:// @spec https://github.com/apple-oss-distributions/xnu/blob/main/EXTERNAL_HEADERS/mach-o/nlist.h (nlist_64)
src/link/symbols.xl:8:// @spec https://learn.microsoft.com/en-us/windows/win32/debug/pe-format#coff-symbol-table
src/mir/opt/divide.xl:21:// @spec https://doi.org/10.1145/178243.178249 (Granlund and Montgomery, Division by Invariant Integers)
src/mir/opt/tail.xl:16:// @spec https://doi.org/10.1145/800055.802039 (Burstall and Darlington, recursion to iteration)
src/util/cvdefs.xl:3:// @spec https://github.com/microsoft/microsoft-pdb (include/cvinfo.h)
src/util/cvdefs.xl:4:// @spec https://llvm.org/docs/PDB/CodeViewTypes.html
src/util/hash/sha256.xl:5:// @spec https://csrc.nist.gov/pubs/fips/180-4/upd1/final (FIPS 180-4, section 6.2)
```

### @todo (2)

```
src/codegen/common/layout.xl:15:// @todo recorded layouts of `declare`d types are not in the flat HIR; such a type is laid out by
src/codegen/common/layout.xl:16:// @todo the rules above.
```

### @cost (20)

```
src/util/algo/graph.xl:76:/// @cost two passes over the edges and one over the nodes.
src/util/algo/graph.xl:257:/// @cost one DFS, the predecessor graph, and near-linear work over the edges.
src/util/algo/graph.xl:517:/// @cost one pass over the nodes and edges; six arrays of n words.
src/util/algo/sort.xl:42:/// @cost one pass counts all 8 bytes, then one move of every key (and value) per byte that
src/util/algo/sort.xl:43:/// @cost varies; n * 12 bytes of scratch for the pairs, n * 8 for keys alone.
src/util/algo/sort.xl:598:/// @cost `hi` and `lo` are each called once per element.
src/util/algo/sort.xl:741:/// @cost n - 1 compares when `v` is in order; n log2 n at most. n * 4 bytes of scratch.
src/util/bits/bits.xl:20:/// @cost 12 ALU operations and one multiply, no branch, no table.
src/util/bits/bits.xl:42:/// @cost one multiply and one load from a 64-byte table that stays in L1, where a popcount of
src/util/bits/bits.xl:43:/// @cost `~x & (x - 1)` is a chain of about ten operations.
src/util/bits/divmagic.xl:34:/// @cost at most 2 * bits iterations of a few adds and compares; run once per constant.
src/util/bits/divmagic.xl:79:/// @cost at most 2 * bits iterations of a few adds and compares; run once per constant.
src/util/bytes/bytebuf.xl:237:    /// @cost the digit count, then one table load and two stores per two digits.
src/util/collections/idmap.xl:50:    /// @cost one hash, one 8-byte load per group, one key compare per tag match; a miss below 7/8
src/util/collections/idmap.xl:51:    /// @cost load ends in the first group as a rule.
src/util/collections/swiss.xl:256:    /// @cost one allocation of 5 bytes per slot; the control bytes are filled 8 at a time.
src/util/collections/textmap.xl:164:    /// @cost one hash of `s`; then, as a rule, one group of 8 control bytes, one slot and one
src/util/collections/textmap.xl:165:    /// @cost record.
src/util/hash/mix.xl:24:/// @cost one multiply and two shift-xors, no branch.
src/util/hash/mix.xl:47:/// @cost up to 16 bytes: two loads and three multiplies; then two multiplies per 16 bytes.
```

Total: 228 tag lines.
<!-- END COLLECTED TAGS -->
