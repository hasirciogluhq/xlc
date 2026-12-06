#!/bin/bash
# Self-host check: the compiler under test builds xlc from this tree (stage 2), and stage 2 builds
# it again (stage 3). Stage 2 already runs code this tree generated, so stages 2 and 3 must be the
# same bytes (the fixpoint), and stage 3 must pass the unit and e2e tests and check the tree for
# i686, a 32-bit target. A stage 4 would add nothing: it is stage 3 building the same source, and
# the compiler is deterministic, so it is stage 3's bytes again once stage 2 equals stage 3.
#
# The fixpoint proves the compiler consistent, not correct: a miscompile that reproduces itself in
# the compiler it builds leaves stages 2 and 3 equal. --stage1 adds the checks against it. The
# compiler under test must then be stage 1, built from this tree by another compiler (the released
# xlc). test/selfhost/diff.sh runs stage 1 and stage 3 on every test input: two compilers of the
# same source made by different code generators must exit, print and write the same bytes. The
# stage1 part also runs the unit and e2e tests of stage 1 (CI leaves it out: diff.sh covers the
# same inputs against stage 3). --digests
# writes the digests of stage 3's objects of the tree for every target (diff.sh); CI compares them
# across runners.
#
# With the source of the `xl` tool (a checkout of github.com/hasirciogluhq/xlang), stage 3 builds
# `xl` from its src/main.xl with the stdlib, and the program must start and print its version: a
# large real program the compiler did not grow up with. Without the source this prints a "skip".
#
# The checks after the fixpoint run at the same time. The output of each is printed as soon as it
# ends, with its time; while checks run, a line every minute names them and how long they ran.
#
# The check has parts, and --only runs some of them; CI runs each on a runner of its own:
#   chain   stages 2 and 3, the fixpoint and i686
#   stage1  the unit and e2e tests of stage 1 (needs --stage1)
#   stage3  the unit and e2e tests of stage 3
#   diff    stage 1 against stage 3 on every test input, and --digests (needs --stage1)
#   xl      stage 3 builds the xl tool (needs --xl)
# Without chain, --stage3 names the stage 3 a run of chain made, and nothing is built.
#
#   test/selfhost/run.sh [-o <file>] [--xl <dir>] [--stage1] [--digests <file>] [-j N]
#                        [--only <part,...>] [--stage3 <file>] [path/to/xlc]
#     path/to/xlc      the compiler under test (default: $XLC, else `xlc` on PATH)
#     -o <file>        copy stage 3 to <file> when every check passed (CI ships it)
#     --xl <dir>       the xlang checkout (default: $XL_SOURCE; none: the xl step is skipped)
#     --stage1         the compiler under test is stage 1 of this tree: test it and diff it
#     --digests <file> with --stage1: the digests of stage 3's objects of the tree (diff.sh)
#     -j N             the parallelism of the unit tests and diff.sh (default: one per CPU)
#     --only <parts>   the parts to run, separated by commas (default: every part that applies)
#     --stage3 <file>  the stage 3 to check when chain is not run
#
# The stdlib flags come from the harness (`bun tools/harness/main.ts flags`, docs/harness.md),
# which fetches the pinned stdlib on first use; the unit tests run through it too. CI runs this
# through `harness selfhost` on every release host. The byte comparison needs a linker that does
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

# Checks in the background: `start NAME CMD...` runs CMD with its output in a log and its exit
# status in a file of its own; `finish` waits for every started check, prints the log of each as
# soon as it ends with its time, records a failure, and every minute names the checks still
# running. The status file, not `kill -0`, says a check ended: an ended child stays a zombie.
names=()
pids=()
began=()
start() {
  local i=${#names[@]} name=$1
  shift
  ( ("$@") >"$work/log-$i" 2>&1; echo $? >"$work/rc-$i" ) &
  pids+=($!)
  names+=("$name")
  began+=("$SECONDS")
}
finish() {
  local i left=${#names[@]} said=$SECONDS rc running
  local ended=()
  while [ "$left" -gt 0 ]; do
    for i in "${!names[@]}"; do
      [ -z "${ended[$i]:-}" ] && [ -f "$work/rc-$i" ] || continue
      ended[$i]=1
      left=$((left - 1))
      wait "${pids[$i]}" 2>/dev/null
      rc=$(cat "$work/rc-$i")
      cat "$work/log-$i"
      if [ "$rc" = 0 ]; then
        echo "--   [selfhost] ${names[$i]}: done in $((SECONDS - began[$i])) s"
      else
        echo "FAIL [selfhost] ${names[$i]} (exit $rc after $((SECONDS - began[$i])) s)"
        fail=1
      fi
    done
    [ "$left" -gt 0 ] || break
    if [ $((SECONDS - said)) -ge 60 ]; then
      running=
      for i in "${!names[@]}"; do
        [ -n "${ended[$i]:-}" ] || running="$running, ${names[$i]} ($((SECONDS - began[$i])) s)"
      done
      echo "--   [selfhost] running: ${running#, }"
      said=$SECONDS
    fi
    sleep 1
  done
  names=()
  pids=()
  began=()
}

# The harness (docs/harness.md): the stdlib flags, one per line, and the unit tests.
harness() { bun "$root/tools/harness/main.ts" "$@"; }
flags=$(harness flags) || { echo "FAIL [selfhost] harness flags"; exit 1; }
args=()
while IFS= read -r a; do args+=("${a%$'\r'}"); done <<<"$flags"
export XLANG_STD=${XLANG_STD:-$(harness std)}

# Stage 1 is tested while the chain is built.
if want stage1; then
  start "stage 1 unit tests" harness unit "$(native "$xlc")" -j "$jobs"
  start "stage 1 e2e tests" "$root/test/e2e/run.sh" "$xlc"
fi

if want chain; then
  prev=$xlc
  for s in 2 3; do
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

  if cmp -s "$work/stage2/xlc$exe" "$stage3"; then
    echo "ok   [selfhost/fixpoint]"
  else
    echo "FAIL [selfhost/fixpoint] stages 2 and 3 differ"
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

# Stage 3 builds the xl tool from its source, and the program starts.
xlchain() {
  local xl=$work/xl/xl$exe
  mkdir -p "$work/xl"
  if ! (cd "$xlsrc" && "$stage3" src/main.xl "${args[@]}" -o "$(native "$xl")") >"$work/xl.log" 2>&1; then
    echo "FAIL [selfhost/xl] stage 3 does not build xl"
    sed -n 1,40p "$work/xl.log"
    return 1
  fi
  local v
  if ! v=$("$xl" version 2>&1); then
    echo "FAIL [selfhost/xl] the xl stage 3 built does not start: $v"
    return 1
  fi
  echo "ok   [selfhost/xl] stage 3 builds xl ($v)"
}

if want chain; then start "i686" i686; fi
if want stage3; then
  start "stage 3 unit tests" harness unit "$(native "$stage3")" -j "$jobs"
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
