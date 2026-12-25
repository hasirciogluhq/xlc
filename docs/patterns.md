# Patterns of a `case`

```
switch shape {
    case Shape.Dot(0), Shape.Dot(10..20) { return 1 }
    case Shape.Line(a, Option.Some(b)) { return a * b }
    case Shape.Line(_, Option.None) { return 0 }
    case Shape.Dot(n) { return n }
}
switch method { case "get", "head" { ... } default { ... } }
switch c { case b'0'..=b'9' { ... } default { ... } }
```

## Forms

- A constant: an integer, a bool, an enum member, a string literal, a `const`. A value that is no
  constant is E0707.
- `lo..hi` and `lo..=hi`: integers only. A range without a value is E0709.
- `E.V`: the variant `V` of a payload enum, with any payload. `E.V(p, q)` has one pattern for each
  value of the payload, and any of them MAY be a variant again.
- A name, only inside a payload: it binds the value. `_` ignores it. A name never means a `const`
  there; compare in the arm, or write the literal.

A `switch` takes an integer, a bool, an enum or a `str` (E0709). A pattern that binds a name MUST
stand alone in its `case` (E0749).

## Coverage

- A `switch` on a payload enum without `default` MUST cover every value (E0750). The message shows
  what is left, such as `E.B(Option.None)`.
- Another `switch` MAY leave values out. When its cases do cover the type (`true` and `false`, or
  ranges over all of `u8`), the function does not need a `return` after it.
- The same holds for a `switch` with a `case` for every member of an enum. A cast can make a value that is
  no member. It matches no `case`: control goes on behind the `switch`, and where the function ends there
  without a `return` the program traps. Write a `default` or a `return` to handle such a value.
- A pattern that no value can reach, because earlier ones take them all, is E0709. A range that
  covers only a part of a later one is allowed.

## Ownership

An arm that binds a value that needs drop takes the whole payload from an owned subject, and drops
the values it does not name. A subject behind a pointer or in a field only lends its values. See
docs/ownership.md.

The code is `src/lower/pattern.xl`: reading, tests and coverage; `src/lower/sum.xl` binds the names.
