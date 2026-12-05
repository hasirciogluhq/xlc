#!/bin/bash
# Self-host check: the compiler under test builds xlc from this tree (stage 2), stage 2 builds it
# again (stage 3), and stage 3 once more (stage 4). Stage 2 already runs code this tree generated,
# so stages 2, 3 and 4 must be the same bytes (the fixpoint), and stage 3 must pass the unit and e2e
# tests and check the tree for i686, a 32-bit target.
#
# The fixpoint proves the compiler consistent, not correct: a miscompile that reproduces itself in
# the compiler it builds leaves stages 2, 3 and 4 equal. --stage1 adds the checks against it. The
# compiler under test must then be stage 1, built from this tree by another compiler (the released
# xlc). Stage 1 passes the unit and e2e tests too, while the chain is built, and
# test/selfhost/diff.sh runs stage 1 and stage 3 on every test input: two compilers of the same
# source made by different code generators must exit, print and write the same bytes. --digests
# writes the digests of stage 3's objects of the tree for every target (diff.sh); CI compares them
# across runners.
#
# With the source of the `xl` tool (a checkout of github.com/hasirciogluhq/xlang) the chain is
# closed through it: stage 3 builds `xl` (`xl build` of its src/main.xl), that `xl` builds xlc from
# this tree with stage 3 as its compiler, and the result must be stage 3 byte for byte. Then the new
# `xl` must pass the xl tool's own tests (test/run.sh of the checkout: no network, no secrets).
# Without the source these steps print a "skip" line.
#
# The checks after the fixpoint run at the same time; the output of each is printed when it ends.
#
# The check has parts, and --only runs some of them; CI runs each on a runner of its own:
#   chain   stages 2, 3 and 4, the fixpoint and i686
#   stage1  the unit and e2e tests of stage 1 (needs --stage1)
#   stage3  the unit and e2e tests of stage 3
#   diff    stage 1 against stage 3 on every test input, and --digests (needs --stage1)
#   xl      the chain through the xl tool (needs --xl)
# Without chain, --stage3 names the stage 3 a run of chain made, and nothing is built.
#
#   test/selfhost/run.sh [-o <file>] [--xl <dir>] [--stage1] [--digests <file>] [-j N]
#                        [--only <part,...>] [--stage3 <file>] [path/to/xlc]
#     path/to/xlc      the compiler under test (default: $XLC, else `xlc` on PATH)
#     -o <file>        copy stage 3 to <file> when every check passed (CI ships it)
#     --xl <dir>       the xlang checkout (default: $XL_SOURCE; none: the xl steps are skipped)
#     --stage1         the compiler under test is stage 1 of this tree: test it and diff it
#     --digests <file> with --stage1: the digests of stage 3's objects of the tree (diff.sh)
#     -j N             the parallelism of the unit tests and diff.sh (default: one per CPU)
#     --only <parts>   the parts to run, separated by commas (default: every part that applies)
#     --stage3 <file>  the stage 3 to check when chain is not run
#
# The stdlib and module flags are the ones `xl build` passes for this project (`xl env --json`).
# CI runs it on every runner that has the `xl` tool. The byte comparison needs a linker that does
# not stamp the time into the image: xlc's own PE linker writes a hash of the image as its stamp.
# This is the chain of the host's own target. test/selfhost/cross.sh runs the same chain on a Mac
# for the targets the Mac is not (x86-64 macOS under Rosetta, Linux x86-64 and arm64 in Docker,
# Windows x86-64 under CrossOver); it is run by hand, not in CI.
set -u
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
usage() {
  echo "usage: $0 [-o <file>] [--xl <dir>] [--stage1] [--digests <file>] [-j N] [--only <part,...>] [--stage3 <file>] [path/to/xlc]" >&2
  exit 2
}
keep=
xlsrc=${XL_SOURCE:-}
xlc=
stage1=no
digests=
only=
given3=
jobs=${NUMBER_OF_PROCESSORS:-$(getconf _NPROCESSORS_ONLN 2>/dev/null || echo 2)}
while [ $# -gt 0 ]; do
  case "$1" in
    -o) [ $# -ge 2 ] || usage; keep=$2; shift 2 ;;
    --xl) [ $# -ge 2 ] || usage; xlsrc=$2; shift 2 ;;
    --stage1) stage1=yes; shift ;;
    --digests) [ $# -ge 2 ] || usage; digests=$2; shift 2 ;;
    -j) [ $# -ge 2 ] || usage; jobs=$2; shift 2 ;;
    --only) [ $# -ge 2 ] || usage; only=$2; shift 2 ;;
    --stage3) [ $# -ge 2 ] || usage; given3=$2; shift 2 ;;
    -*) usage ;;
    *) xlc=$1; shift ;;
  esac
done
[ -z "$digests" ] || [ "$stage1" = yes ] || { echo "error: --digests needs --stage1" >&2; exit 2; }
if [ -z "$only" ]; then
  only=chain,stage3,xl
  [ "$stage1" = no ] || only=$only,stage1,diff
fi
# want PART: the run includes PART.
want() { case ",$only," in *",$1,"*) return 0 ;; esac; return 1; }
for p in ${only//,/ }; do
  case "$p" in chain | stage1 | stage3 | diff | xl) ;; *) echo "error: unknown part '$p'" >&2; exit 2 ;; esac
done
if { want stage1 || want diff; } && [ "$stage1" = no ]; then echo "error: --only stage1 and diff need --stage1" >&2; exit 2; fi
if want chain && [ -n "$given3" ]; then echo "error: --stage3 is for a run without chain" >&2; exit 2; fi
if ! want chain && [ -z "$given3" ] && { want stage3 || want diff || want xl; }; then
  echo "error: without chain, --stage3 names the stage 3 to check" >&2; exit 2
fi
[ -z "$keep" ] || want chain || { echo "error: -o needs chain" >&2; exit 2; }
xlc=${xlc:-${XLC:-xlc}}
case "$xlc" in */*) xlc="$(cd "$(dirname "$xlc")" && pwd)/$(basename "$xlc")" ;; esac
[ -z "$given3" ] || given3="$(cd "$(dirname "$given3")" && pwd)/$(basename "$given3")"
if [ -n "$digests" ]; then
  mkdir -p "$(dirname "$digests")"
  digests="$(cd "$(dirname "$digests")" && pwd)/$(basename "$digests")"
fi
if [ -n "$xlsrc" ]; then
  [ -f "$xlsrc/src/main.xl" ] || { echo "FAIL [selfhost/xl] no src/main.xl in '$xlsrc'"; exit 1; }
  xlsrc=$(cd "$xlsrc" && pwd)
fi
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
exe=
case "$(uname -s)" in MINGW* | MSYS* | CYGWIN*) exe=.exe ;; esac
# A path as a native program reads it from the environment: `C:/x/y` in Git Bash, unchanged elsewhere.
native() { if command -v cygpath >/dev/null 2>&1; then cygpath -m "$1"; else printf '%s' "$1"; fi; }
fail=0

# Checks in the background: `start NAME CMD...` runs CMD with its output in a log; `finish` waits
# for every started check in the order they were started, prints each log and records a failure.
names=()
pids=()
start() {
  local name=$1
  shift
  ("$@") >"$work/log-${#names[@]}" 2>&1 &
  pids+=($!)
  names+=("$name")
}
finish() {
  local i
  for i in "${!pids[@]}"; do
    if wait "${pids[$i]}"; then
      cat "$work/log-$i"
    else
      cat "$work/log-$i"
      echo "FAIL [selfhost] ${names[$i]}"
      fail=1
    fi
  done
  names=()
  pids=()
}

# A JSON string with `\\` unescaped (`xl env` escapes nothing else in a path).
unescape() { printf '%s' "${1//\\\\/\\}"; }

# The "arguments" array of `xl env --json`: "a","b",... split at `","`.
json=$(cd "$root" && xl env --json src/main.xl) || { echo "FAIL [selfhost] xl env"; exit 1; }
list=${json#*\"arguments\":[}
list=${list%%]*}
args=()
rest=${list#\"}
rest=${rest%\"}
while [ -n "$rest" ]; do
  case "$rest" in
    *'","'*) a=${rest%%'","'*}; rest=${rest#*'","'} ;;
    *) a=$rest; rest= ;;
  esac
  args+=("$(unescape "$a")")
done
# The stdlib import root of the same output, for the xl tool's tests.
std=${json#*\"std\":\"}
std=$(unescape "${std%%\"*}")

# Stage 1 is tested while the chain is built.
if want stage1; then
  start "stage 1 unit tests" "$root/test/unit/run.sh" "$xlc" -j "$jobs"
  start "stage 1 e2e tests" "$root/test/e2e/run.sh" "$xlc"
fi

if want chain; then
  prev=$xlc
  for s in 2 3 4; do
    mkdir -p "$work/stage$s"
    out="$work/stage$s/xlc$exe"
    if ! (cd "$root" && "$prev" src/main.xl "${args[@]}" -o "$out") >"$work/stage$s.log" 2>&1; then
      echo "FAIL [selfhost/stage$s] build"
      sed -n 1,40p "$work/stage$s.log"
      finish
      exit 1
    fi
    echo "ok   [selfhost/stage$s]"
    prev=$out
  done
  stage3=$work/stage3/xlc$exe

  if cmp -s "$work/stage2/xlc$exe" "$stage3" && cmp -s "$stage3" "$work/stage4/xlc$exe"; then
    echo "ok   [selfhost/fixpoint]"
  else
    echo "FAIL [selfhost/fixpoint] stages 2, 3 and 4 differ"
    finish
    exit 1
  fi
else
  stage3=$given3
fi

# The tree must also compile for a 32-bit target, where `usize` is not `u64`: stage 3 checks it
# for i686 Windows (no code generation, no linker).
i686() {
  if (cd "$root" && "$stage3" src/main.xl "${args[@]}" --target i686-pc-windows-msvc --check) \
       >"$work/i686.log" 2>&1; then
    echo "ok   [selfhost/i686] the tree compiles for i686"
  else
    echo "FAIL [selfhost/i686] the tree does not compile for i686"
    sed -n 1,40p "$work/i686.log"
    return 1
  fi
}

# The chain closed through the xl tool.
xlchain() {
  # `xl` takes the nearest xlang.toml upward as the project, so a checkout inside this tree (CI puts
  # it in build/xlang) would be built as part of xlc. A copy in the work directory is not.
  local src=$work/xlang xl=$work/xl/xl$exe
  mkdir -p "$work/xl" "$src"
  cp -R "$xlsrc/src" "$xlsrc/test" "$src/" || { echo "FAIL [selfhost/xl] cannot copy $xlsrc"; return 1; }
  for f in xlang.toml xlang.lock; do [ ! -f "$xlsrc/$f" ] || cp "$xlsrc/$f" "$src/"; done
  if ! (cd "$src/src" && XLC=$(native "$stage3") xl build main.xl -o "$(native "$xl")") >"$work/xl.log" 2>&1; then
    echo "FAIL [selfhost/xl] stage 3 does not build xl"
    sed -n 1,40p "$work/xl.log"
    return 1
  fi
  echo "ok   [selfhost/xl] stage 3 builds xl"
  if ! (cd "$root" && XLC=$(native "$stage3") "$xl" build src/main.xl -o "$(native "$work/xl/xlc$exe")") \
       >"$work/xl-xlc.log" 2>&1; then
    echo "FAIL [selfhost/xl-build] the new xl does not build xlc"
    sed -n 1,40p "$work/xl-xlc.log"
    return 1
  fi
  if cmp -s "$work/xl/xlc$exe" "$stage3"; then
    echo "ok   [selfhost/xl-build] the new xl builds stage 3"
  else
    echo "FAIL [selfhost/xl-build] the xlc the new xl builds differs from stage 3"
    return 1
  fi
  if bash "$src/test/run.sh" "$xl" "$stage3" "$std" >"$work/xl-test.log" 2>&1; then
    echo "ok   [selfhost/xl-test] $(tail -n 1 "$work/xl-test.log")"
  else
    grep -v '^ok ' "$work/xl-test.log"
    echo "FAIL [selfhost/xl-test] the new xl fails its tests"
    return 1
  fi
}

if want chain; then start "i686" i686; fi
if want stage3; then
  start "stage 3 unit tests" "$root/test/unit/run.sh" "$stage3" -j "$jobs"
  start "stage 3 e2e tests" "$root/test/e2e/run.sh" "$stage3"
fi
if want diff; then
  if [ -n "$digests" ]; then
    start "stage 1 and stage 3 differ" "$here/diff.sh" -j "$jobs" --digests "$digests" "$xlc" "$stage3"
  else
    start "stage 1 and stage 3 differ" "$here/diff.sh" -j "$jobs" "$xlc" "$stage3"
  fi
fi
if want xl; then
  if [ -n "$xlsrc" ]; then
    start "xl chain" xlchain
  else
    echo "skip [selfhost/xl] no xl source (--xl <dir> or XL_SOURCE)"
  fi
fi
finish

[ "$fail" = 0 ] || exit 1
if [ -n "$keep" ]; then
  mkdir -p "$(dirname "$keep")"
  cp "$stage3" "$keep" || { echo "FAIL [selfhost] cannot copy stage 3 to $keep"; exit 1; }
  echo "ok   [selfhost] stage 3 copied to $keep"
fi
echo "ok   [selfhost] every check of $only passed"
