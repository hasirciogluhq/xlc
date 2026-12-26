# xlc -- agent rules

This file holds only what an agent must always know: standing rules. A rule MAY describe a state
the repository has not reached yet. Plans, tasks, progress, known gaps and design notes MUST NOT
be written here. The words MUST, MUST NOT, SHOULD and MAY are used as in RFC 2119.

## Writing

- Every document, rule, skill and note MUST be in RFC style: short, plain English, ASCII only.
- Basic Markdown is allowed: headings, a "-" at the start of a line, code blocks, and **bold** to
  underline a point. Decoration MUST NOT be used.
- Repository content MUST be English: code, comments, docs, commits, diagnostics. User chat is
  Turkish.

## Documents

- Documents, plans included, MUST live in docs/.
- A change that makes a document wrong MUST update it in the same change.
- When a document disagrees with the source, the source wins and the document MUST be fixed.

## Scope

- xlc is the xlang compiler. It translates its input and returns the result as a file or on
  stdout.
- xlc MUST NOT package, run programs, manage packages or the stdlib, or use the network. These
  belong to the `xl` tool.
- xlc MAY write a cache, only below the cache root it is given or its documented default.
- The compiler MUST NOT know any library type of the programs it translates. A library plugs in
  only through language forms.
- The language and the CLI live in https://github.com/hasirciogluhq/xlang. The stdlib lives in
  https://github.com/hasirciogluhq/xl-std. A stdlib break caused by a compiler change is fixed
  there, not here.

## Code

- The compiler MUST be written in xlang, including its code generator.
- The source MUST build with the released xlc that tools/harness/toolchain.json pins. CI moves
  that pin to each release it publishes (docs/harness.md); it MUST NOT be moved back by hand
  unless the new release is broken.
- The `xl` tool MUST NOT be used in this repository. Build, test and fetch the toolchain only
  through the harness: `bun tools/harness/main.ts <command>` (docs/harness.md). Build with
  `bun tools/harness/main.ts build -o <dir>/xlc`.
- The harness and the quick checks (tools/quick, tools/mcp; docs/quick.md) are the only code not
  written in xlang: test drivers in TypeScript on Bun. They MUST NOT hold compiler logic.
- Each part of the compiler (a directory of src/, such as lang, sema, mir, link) MUST be a separate
  compiler unit. This is not the `.xlu` unit of docs/units.md.
  - A compiler unit MUST have one job and one public entry, its `index.xl`. Other units MUST
    import only that entry.
  - Imports between compiler units MUST NOT form a cycle.
  - A compiler unit MUST take its input and return its result through that entry, and MUST NOT
    share mutable global state with another unit.
  - A compiler unit MUST be testable without the CLI and MUST have its own `@test` functions.
- The skill `xl-code-quality` MUST be loaded before .xl code is written or reviewed, by subagents too.
  Its rules are the least that is asked; this file wins where they differ.
- Comments MUST NOT carry tags such as @grammar, @invariant or @spec; the fact stands in plain words.
- A change MUST leave the code it touches better: what the skill's review list finds in the touched
  functions and types is fixed, and the touched part moves toward a compiler unit. A refactoring that
  goes beyond the touched files MUST be a commit of its own that changes no behavior.

## Tests

- Tests MUST be written in xlang. The harness and shell scripts MAY drive them.
- A unit test checks a function or type of the compiler. It MUST be a `@test fn` in the source file,
  directly below what it tests. A test file of its own MUST NOT be added for it. Unit tests SHOULD
  be the bulk.
- A program the compiler has to translate or refuse is input, not compiler source, and stays a file:
  it may use forms the pinned xlc does not know, or must not compile. A `*.test.xl` program in
  test/unit checks what the language does; one in test/unit/diag names each diagnostic it expects on
  the line that gets it, as `// expect: error[E0716]` or `// expect: warning[W0770]`; a diagnostic
  it does not name fails the test. `bun tools/harness/main.ts unit <xlc>` runs both.
- An e2e test checks what depends on the OS, the CPU or a real toolchain. The e2e set SHOULD stay
  small.
- Every compiler bug fix MUST add a test that fails without it. A bug seen on one OS only MUST
  also add an e2e test.
- Run the tests of what changed while working, and each full suite once at the end.
- A release MUST be built only from a tree whose tests pass on the OS being built.
- Work is tested locally, macOS first: arm64 natively, x86-64 under Rosetta. When macOS passes,
  what depends on the OS SHOULD be checked on Windows x64 with `kr` and on Linux in a container.
  Every other target is left to CI. This holds in this repository and in xl-std.
- Local Linux tests MUST run in one long-lived container: the repository bound as a volume, each
  test started with `exec`, the container kept running between tests. Only the tests of what
  changed run there.
- An agent that implements a change tests it on every local system and reports the results. Before the
  push the main session itself runs the unit suite, the e2e suite of macOS and the self-host check
  once on the finished tree. Subagents MUST NOT run the full e2e suite.
- The e2e suite starts a new container per test when `docker` is on PATH: run it with `docker` off
  PATH.
- `kr EXE [ARGS]` runs a Windows x64 or x86 program under Wine and returns its exit code
  (`kr --help`). An argument that names an existing file becomes its Windows path. An exe outside
  the drives of the bottle is copied in without the files next to it; `kadeh bottle mount` shows a
  folder to the bottle.
- Checks while working SHOULD use the MCP server `xlc-quick`, or `bun tools/quick/main.ts`.
- CI is the last check of finished work. Work MUST NOT wait for a CI run.

## Editing

- File edits MUST use the Read, Edit and Write tools. `sed`, `awk`, `perl`, `python`, heredocs
  and shell redirection MUST NOT write file text. They fail silently; Edit fails loudly.
- The only exception is the same one-line change in many files. Moving and deleting whole files
  MAY use the shell.

## Issues and Git

- This repository tracks only clear compiler bugs and compiler features. Stdlib issues belong
  in the xl-std repository, everything else in the xlang repository.
- Commit and push only when asked.
- The repository has one branch, `main`. Commit messages MUST be Conventional Commits with the
  area as the scope (`fix(codegen): ...`); release-please derives the version from them.
- XLC_VERSION, .release-please-manifest.json and CHANGELOG.md MUST NOT be edited by hand;
  release-please sets them in its release pull request.
- Commits and pull requests MUST NOT carry Co-Authored-By trailers or any AI attribution.
- Published history MUST NOT be rewritten or force-pushed without an explicit request.
