# Harness

The harness builds xlc and drives its tests. It is meant for CI and agents; a person seldom
needs it by hand. It is the only code of this repository not written in xlang: TypeScript on
Bun, in tools/harness/main.ts. It holds no compiler logic. The `xl` tool is not used.

Run it from anywhere in the tree:

```
bun tools/harness/main.ts <command> [arguments]
```

## Toolchain

tools/harness/toolchain.json pins the released xlc (a version of
github.com/hasirciogluhq/xlc) and the stdlib (a tag and commit of
github.com/hasirciogluhq/xl-std). On first use the harness fetches both into build/harness/:
- build/harness/xlc/VERSION/xlc: the release archive of the host, checked against the release's
  checksums.txt;
- build/harness/std/TAG/src: a shallow clone of the tag, checked against the pinned commit;
- build/harness/units: the stdlib as a unit (docs/units.md), one per compiler binary and
  configuration.

A program gets the stdlib with `-M std=DIR --import std -DfeatureDefaultAllocator=true`
(`flags` prints them). Environment overrides: HARNESS_XLC (a released xlc already on disk),
HARNESS_STD (a stdlib import root), HARNESS_STD_REPOSITORY (another clone source of xl-std).
To move to a new xlc or stdlib, change toolchain.json.

## Commands

- `setup`: fetch the toolchain; `env`, `xlc`, `std`, `flags` print it.
- `build [-o FILE] [--xlc XLC] [flags]`: build src/main.xl with the stdlib. Default: build/xlc
  with the released xlc.
- `run [--xlc XLC] FILE [flags] [-- args]`: build FILE with the stdlib and run it. The compiler is
  `--xlc`, else XLC, else the released xlc.
- `unit [XLC] [-j N] [--source] [patterns]`: the unit tests (below). XLC defaults to $XLC, else
  build/xlc. A pattern keeps the files whose path holds it.
- `e2e [XLC]`: test/e2e/run.sh, with XLANG_STD set to the stdlib.
- `native`: test/native/run.sh (macOS), its programs built by `run`.
- `test [XLC]`: `unit`, then `e2e`.
- `selfhost [args]`: test/selfhost/run.sh; `cross [args]`: test/selfhost/cross.sh. The scripts
  take the stdlib flags and run the unit tests through the harness.

## Unit tests

`unit` runs two kinds of programs, N at a time (default: one per CPU), and prints one
`ok   [unit/NAME]` or `FAIL [unit/NAME]` line per program, in file order.

1. test/unit/diag (and its subdirectories): programs the compiler must refuse or warn about,
   every `.xl` file except `*_helper.xl` (a module other programs import). Each is run as
   `xlc FILE --check` (no stdlib, no code generation) and says what it expects in comments:

   ```
   N = 6    // expect: error[E0716]         a diagnostic of this code on this line
   N = 6    // expect: error[E0716]@5       ... at column 5 of this line
   // expect-file: warning[W0301]           one of this code on any line, or on none
   // expect-message: text                  the output holds this text
   ```

   Several codes may follow one `expect:`. The run must report every expected diagnostic and no
   other error or warning, and exit 1 when an error is expected, else 0. One code reported twice
   at the same line and column fails the program. A diagnostic reported in another file is
   matched by `expect-file` only.

2. test/unit/**/*.test.xl: programs on std/testing, built with the stdlib and
   `-DxlTestNoColor`, then run from the repository root; a program passes when it exits 0. The
   line gives the build and run times.

The test programs read the stdlib from its unit: the harness writes it once with
`xlc --emit=unit std` and passes `--unit std=FILE`, so std is not compiled again for every
program. `--source` compiles std from its source instead.
