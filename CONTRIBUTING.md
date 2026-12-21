# Contributing to xlc

`xlc` is licensed under the [Apache License 2.0](LICENSE). Unless you state otherwise, any
contribution you submit is licensed under the same terms (Apache-2.0 section 5).

## Scope

`xlc` only translates source into an object, library, executable or C header. Running programs,
package management and the standard library belong to other repositories. Where an issue goes
is in [SUPPORT.md](SUPPORT.md); open an issue first for a new target, flag or diagnostic, and in
the [xlang](https://github.com/hasirciogluhq/xlang) repository for a language change.

## Workflow

1. Fork, branch from `main`, keep the change focused.
2. Build and test. The compiler is written in xlang; the harness (Bun, `tools/harness`,
   [docs/harness.md](docs/harness.md)) fetches the pinned released xlc and stdlib and drives
   every test (`h` below is `bun tools/harness/main.ts`; run `bun install` once first):
   ```
   h help                                  # every command, with examples
   h build                                 # the compiler, build/xlc
   h unit build/xlc                        # results that are the same on every OS and CPU
   h e2e build/xlc                         # programs built, linked and run on the host
   h native                                # the encoders against the system assembler
   h selfhost build/xlc                    # xlc builds itself to the same bytes, then unit and e2e
   h selfhost --stage1 --xl ../xlang build/xlc   # what CI runs on each host
   ```
   With `--xl <xlang checkout>` (or `XL_SOURCE`) the self-built xlc must build the `xl` tool
   from its source, and that program must start. `--stage1`
   says the compiler under test was built from this tree: it passes the unit and e2e tests too,
   and the diff part runs it and stage 3 on every test input, which must give the same exit,
   messages and bytes. `-o <file>` keeps stage 3; the release ships it. CI also compares the
   objects every host's stage 3 makes of the tree for every target (`--digests`).
   docs/harness.md ("Self-host") lists the parts.
   `h e2e` also cross-builds Linux programs and runs them in Docker when `docker` and `ld.lld`
   are present, and links Windows executables when `lld-link` is present.
   On a Mac, `h cross build/xlc` runs the self-host chain for the other targets:
   x86-64 macOS under Rosetta, Linux x86-64 and arm64 in Docker, Windows x86-64 under CrossOver
   (`h help cross` says what each needs). CI does not run it.
3. Every fixed bug gets a test that fails without the fix. A result that is the same on every
   OS and CPU is a unit test in `test/unit/`: a `*.test.xl` program on std/testing, or a
   program in `test/unit/diag/` the compiler must refuse or warn about. Such a program names
   each diagnostic it expects in a comment on the line that gets it (`// expect: error[E0716]`,
   `// expect: warning[W0770]`); `h unit` runs every file there, so a new test is one new file.
   What depends on the OS, the CPU or a real toolchain is a small program in `test/e2e/` with a
   check in `tools/harness/src/testing/e2e/cases/` (its exit code names the failed check). Both
   use the compiler you pass.
4. Language behavior is also exercised by the tests of
   [xl-std](https://github.com/hasirciogluhq/xl-std); run them against your build for a semantic
   change.
5. Update the documentation for user-visible changes: this repository (`README.md`,
   `docs/codegen.md`) and [xlang-docs](https://github.com/hasirciogluhq/xlang-docs).
6. Install the git hooks once per clone: `scripts/install-hooks.sh`. The pre-commit hook checks
   the compiler comment tags (`COMPILER-TAGS.md`); `scripts/tags.sh check` runs it by hand.
7. Write commit messages as [Conventional Commits](https://www.conventionalcommits.org/) with
   the area as the scope: `fix(codegen): ...`, `feat(cli): ...`, `perf(optimizer): ...`,
   `docs: ...`. release-please builds the version and `CHANGELOG.md` from them (README.md,
   "Releases").
8. Open a pull request against `main` and fill in the template.

## Code

- Compiler code is xlang, in the style of the stdlib: `for x in`, ternary, `switch`, `defer`,
  `String`, `Vec<T>`. Comments are English and explain each non-obvious layout, flag or ABI
  rule, with a link to the specification.
- A diagnostic has a code and says how to fix the problem.
- When a part is ported from the old C++ compiler, its bugs are fixed, not copied; the fix is
  noted in the comment.

## Security and conduct

Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md). Participation is
governed by the [Code of Conduct](CODE_OF_CONDUCT.md).
