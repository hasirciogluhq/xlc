# Inline tests

How a program's unit tests sit next to its code, and how `xlc --test` builds them. Decided with
the user on 2026-12-21. The compiler collects the tests; the runner is library code, outside this
repository.

## The form

```xlang
fn add(a: i32, b: i32) -> i32 { return a + b }

@test fn addWorks() {
    assert!(add(1, 2) == 3)
}
```

- `@test fn name()`: a module-level function with no generics, no parameters and no return type.
  Any other use is E0790 (src/lower/hooks.xl).
- A test is in the module it tests, so it may be private and call private functions.
- `test` is a builtin definition: true under `--test`, false otherwise. `#if test` keeps code for
  the test build only. It is seldom needed: an ordinary build links only reachable code, and
  nothing calls a test.

## `xlc --test`

src/session/tests.xl, after the attributes are expanded (src/session/compilation.xl `addTests`):

- Each module of the program's own (not one found through a module root, not one of a unit) that
  has tests gets an `@init` function. It calls the function registered for role `test`, once per
  test, in item order: `fn(name: *u8, site: *u8, body: fn())`. `site` is `FILE:LINE`, the file named as
  in a stack trace (docs/codegen.md, "Names of source files").
- The root module gets the entry `__xlTestMain(argc: i32, argv: **u8) -> i32`, which returns the
  result of the function registered for role `testMain`: `fn(argc: i32, argv: **u8) -> i32`.
  Under `--test` it is the only `@entry`; the program's own `@entry` is a plain function.
- E0791 when `testMain` is not registered, or a test exists and `test` is not.
- The source added is printed by `--dump-expanded`.
- The roles are called by name only; the compiler knows no type of the runner.

## Tests

- test/unit/diag/test_attr.xl: E0790.
- test/e2e/inline_tests.xl: collection across modules, order, sites, the entry and `#if test`.
