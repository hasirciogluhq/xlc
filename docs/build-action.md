# Build action

actions/build is a GitHub Action (a composite action) that builds xlang programs and libraries
with xlc on GitHub-hosted and self-hosted runners: Linux, macOS and Windows, x86-64 and arm64. It
installs a released xlc and stdlib, keeps a cache of compiled modules, and uploads the outputs as
an artifact. Anyone may use it; it needs nothing from the repository that uses it but the xlang
sources.

## Usage

```yaml
jobs:
  build:
    strategy:
      matrix:
        runner: [ubuntu-24.04, ubuntu-24.04-arm, macos-15, windows-2025]
    runs-on: ${{ matrix.runner }}
    steps:
      - uses: actions/checkout@v7.0.1
      - uses: hasirciogluhq/xlc/actions/build@action-v0
        with:
          entries: src/main.xl
```

This builds `src/main.xl` with the newest xlc and stdlib into `build/xlang/main` (`main.exe` on
Windows), keeps the object cache of the run, and uploads `build/xlang` as the artifact
`xlang-<os>-<arch>`.

More entries, named outputs, module roots, a cross target and flags:

```yaml
      - uses: hasirciogluhq/xlc/actions/build@action-v0.1.0
        with:
          working-directory: app
          entries: |
            server=src/server.xl
            cli=src/cli.xl
          module-roots: |
            mylib=../mylib/src
          target: aarch64-unknown-linux-gnu
          optimize: "3"
          flags: |
            -DfeatureLogging=true
            --safety checked
          xlc-version: 1.0.0-rc.17
          std-version: 1.6.6
          cache-key-suffix: ${{ matrix.variant }}
          artifact-name: app-linux-arm64
          retention-days: "7"
```

A library:

```yaml
      - uses: hasirciogluhq/xlc/actions/build@action-v0
        with:
          entries: mylib=src/index.xl
          emit: static
```

Outputs `libmylib.a` (`mylib.lib` on Windows). `emit: shared` gives `libmylib.so`,
`libmylib.dylib` or `mylib.dll`; `emit: obj` gives `mylib.o` or `mylib.obj`.

## Versions

- The action is versioned on its own, with Semantic Versioning, starting at 0.1.0. Its tags are
  `action-vX.Y.Z`; `action-vX` follows the newest `X.y.z`.
- The `action-` prefix keeps the action's tags apart from the compiler's (`vX.Y.Z`,
  `vX.Y.Z-rc.N`): `v*` starts the compiler's release build (ci.yml), and tools that look for the
  newest xlc read the `v*` tags. The action makes no GitHub release for the same reason.
- `@action-v0` takes fixes and features of 0.x; `@action-v0.1.0` or a commit SHA pins one.
  Before 1.0 a minor version may change inputs; a patch version does not.
- A release is cut by hand with `.github/workflows/action-release.yml` (`-f version=X.Y.Z`): it
  needs a "### X.Y.Z" entry under "Changes" below and a passed run of
  `.github/workflows/action.yml`, the action's own test on every runner OS. It tags the commit and
  moves the major tag. release-please (the compiler's releases) does not read commits that touch
  only actions/.

## Inputs

| Input | Default | Meaning |
| --- | --- | --- |
| `entries` | (required) | Program roots, one per line: `PATH` or `NAME=PATH` |
| `emit` | `exe` | `exe`, `static`, `shared` or `obj` |
| `target` | host | Target triple (`xlc --target`, README.md) |
| `optimize` | `2` | `-O` level, 0..3 |
| `flags` | | More xlc arguments, split at white space |
| `module-roots` | | `NAME=DIR` per line (`-M`) |
| `working-directory` | `.` | Base of entries, module roots and outputs |
| `output-dir` | `build/xlang` | Directory of the outputs |
| `xlc-version` | `latest` | `latest`, `latest-stable`, `latest-rc` or a version |
| `xlc-path` | | An xlc to use instead of a release |
| `std` | `true` | Build with the stdlib (`-M std=DIR --import std -DfeatureDefaultAllocator=true`) |
| `std-version` | `latest` | As `xlc-version`, for hasirciogluhq/xl-std |
| `std-path` | | A stdlib import root instead of a release |
| `cache` | `incremental` | `incremental`, `unit` or `none` (see "Cache") |
| `cache-key-prefix` | `xlang` | First part of every key; a new value starts a new cache |
| `cache-key-suffix` | | Extra key part, after the toolchain and flags |
| `cache-hash-files` | `**/*.xl`, `**/xlang.toml`, `**/xlang.lock` | Globs whose hash is in the object key |
| `cache-prune` | `true` | Delete objects a successful build no longer uses |
| `upload` | `success` | `always`, `success` or `never` |
| `artifact-name` | `<prefix>-<target>` | `<target>` is the triple, or `<os>-<arch>` of the host |
| `retention-days` | repository setting | Days the artifact is kept |
| `compression-level` | `6` | 0..9 |
| `annotations` | `true` | On a failure, put xlc's diagnostics on the source lines |
| `token` | `github.token` | For the release lookups |

`latest` is the newest stable release, else the newest pre-release; a release counts once its
`checksums.txt` is uploaded, and an xlc release only when it has an archive for the runner's OS
and CPU. Every archive is checked against `checksums.txt`.

## Outputs

`outcome` (`success` or `failure`), `xlc`, `xlc-version`, `std-dir`, `std-version`,
`output-dir`, `cache-hit` (`exact`, `partial` or `none`), `compiled` and `reused` (object counts
of the incremental cache), `artifact-name`, `artifact-id`, `artifact-url`.

## Cache

There are two caches, both in the GitHub Actions cache of the repository.

- Toolchain: xlc and the stdlib, keyed by host and versions. A miss is saved at once.
- Build: chosen by `cache`.

`cache: incremental` (default). xlc builds with `--incremental --cache-dir DIR --shared-cache-dir DIR`:
one object per module of the program, named by the hash of the module, of what it uses of its
imports, of the flags and of the compiler, and by the sum of its bytes (docs/units.md, "Object cache"),
and one unit for the stdlib and for each package of `module-roots` (docs/units.md, "Ready units").
Both directories are saved together. An xlc without `--shared-cache-dir` (1.0.0-rc.22 and older)
compiles the stdlib and the packages one object per module too. xlc writes each object as soon
as it is compiled, whole or not at all, and compiles a damaged one again. The cache is saved after every run that changed it, also when the build failed or
was cancelled. So if a build compiles 100 modules and fails on the 101st, the next run restores
those 100 and compiles only what is left.

The key is

```
<prefix>-objects-<os>-<arch>-<target>-xlc<v>-std<v>-<flags>[-<suffix>]-<sources>-<run>-<attempt>
```

`<flags>` hashes target, optimization level, stdlib use and `flags`; `<sources>` hashes
`cache-hash-files`. Each run saves under its own key; the restore takes the newest entry of the
same sources, else the newest of the same toolchain and flags. An object restored from a near key
is used only when its hash still matches, so a near restore is never wrong, only less complete. A
run that compiled nothing saves nothing.

After a build that succeeds, objects that no build of the run used are deleted (`cache-prune`),
so the cache does not grow with every change. Units are not pruned: xlc deletes what no build used
for 30 days. This needs an xlc that writes the object manifest
(the first release after 1.0.0-rc.17); with an older xlc the cache is not pruned, and the
repository's cache limit evicts the oldest entries.

`cache: unit`. The stdlib is built once as a unit (`xlc --emit=unit std`, docs/units.md) and
cached by toolchain and flags; each program reads it with `--unit`. Builds of small programs are
faster this way, but each program is compiled whole every time and nothing of a failed build is
kept. Use it for release builds of small programs; use `incremental` for projects with many
modules.

`cache: none`. No build cache.

Executables built with `incremental` keep every function of the program's own modules and what they
reach of the packages; a program built without it keeps only what it reaches, and is optimized as
a whole. Use `cache: unit` or `cache: none` when the size or the speed of the output matters.

## Failures

- All entries are built even when one fails, so the cache gets every object that compiles.
- The diagnostics of a failed entry become annotations on the source lines (`annotations`).
- The job summary lists each entry with its result, size and time, and the object counts.
- The action fails at its last step, after the cache is saved and the artifact (with
  `upload: always`) is uploaded.

## Limits

- Packages of `xlang.toml` are not fetched: that is the `xl` tool's job. Fetch them before the
  action and pass their roots in `module-roots`.
- Windows on arm64 has no xlc release; use `xlc-path` there.
- `flags` is split at white space: a value with a space cannot be passed.

## Files

- actions/build/action.yml: inputs, outputs and steps.
- actions/build/scripts/: plan.sh (versions, keys), toolchain.sh (install and check),
  cache.sh (cache state), build.sh (builds, prune, summary), lib.sh (helpers).
- actions/build/test/: the program the action's own test builds (.github/workflows/action.yml).

## Changes

### Unreleased

- `cache: incremental` keeps the stdlib and the packages as units, with an xlc that can.

### 0.1.0

- First version: builds with a released or given xlc and stdlib on Linux, macOS and Windows;
  incremental object cache kept across failed runs, unit cache, pruning; artifacts per OS and
  target; annotations and job summary.
