#!/bin/bash
# Self-host check: the compiler under test builds xlc from this tree (stage 2), stage 2 builds it
# again (stage 3), and stage 3 once more (stage 4). Stage 2 already runs code this tree generated,
# so stages 2, 3 and 4 must be the same bytes, and stage 3 must pass the unit and e2e tests and
# check the tree for i686, a 32-bit target.
#
# With the source of the `xl` tool (a checkout of github.com/hasirciogluhq/xlang) the chain is
# closed through it: stage 3 builds `xl` (`xl build` of its src/main.xl), that `xl` builds xlc from
# this tree with stage 3 as its compiler, and the result must be stage 3 byte for byte. Then the new
# `xl` must pass the xl tool's own tests (test/run.sh of the checkout: no network, no secrets).
# Without the source these steps print a "skip" line.
#
#   test/selfhost/run.sh [-o <file>] [--xl <dir>] [path/to/xlc]
#     path/to/xlc  the compiler under test (default: $XLC, else `xlc` on PATH)
#     -o <file>    copy stage 3 to <file> when every check passed (release.yml ships it)
#     --xl <dir>   the xlang checkout (default: $XL_SOURCE; none: the xl steps are skipped)
#
# The stdlib and module flags are the ones `xl build` passes for this project (`xl env --json`).
# CI runs it on every runner that has the `xl` tool. The byte comparison needs a linker that does
# not stamp the time into the image: the driver passes /Brepro to lld-link for that.
# This is the chain of the host's own target. test/selfhost/cross.sh runs the same chain on a Mac
# for the targets the Mac is not (x86-64 macOS under Rosetta, Linux x86-64 and arm64 in Docker,
# Windows x86-64 under CrossOver); it is run by hand, not in CI.
set -u
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
keep=
xlsrc=${XL_SOURCE:-}
xlc=
while [ $# -gt 0 ]; do
  case "$1" in
    -o) [ $# -ge 2 ] || { echo "usage: $0 [-o <file>] [--xl <dir>] [path/to/xlc]" >&2; exit 2; }
        keep=$2; shift 2 ;;
    --xl) [ $# -ge 2 ] || { echo "usage: $0 [-o <file>] [--xl <dir>] [path/to/xlc]" >&2; exit 2; }
        xlsrc=$2; shift 2 ;;
    -*) echo "usage: $0 [-o <file>] [--xl <dir>] [path/to/xlc]" >&2; exit 2 ;;
    *) xlc=$1; shift ;;
  esac
done
xlc=${xlc:-${XLC:-xlc}}
case "$xlc" in */*) xlc="$(cd "$(dirname "$xlc")" && pwd)/$(basename "$xlc")" ;; esac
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

prev=$xlc
for s in 2 3 4; do
  mkdir -p "$work/stage$s"
  out="$work/stage$s/xlc$exe"
  if ! (cd "$root" && "$prev" src/main.xl "${args[@]}" -o "$out") >"$work/stage$s.log" 2>&1; then
    echo "FAIL [selfhost/stage$s] build"
    sed -n 1,40p "$work/stage$s.log"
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
  exit 1
fi

# The tree must also compile for a 32-bit target, where `usize` is not `u64`: stage 3 checks it
# for i686 Windows (no code generation, no linker).
if (cd "$root" && "$stage3" src/main.xl "${args[@]}" --target i686-pc-windows-msvc --check) \
     >"$work/i686.log" 2>&1; then
  echo "ok   [selfhost/i686] the tree compiles for i686"
else
  echo "FAIL [selfhost/i686] the tree does not compile for i686"
  sed -n 1,40p "$work/i686.log"
  fail=1
fi

"$root/test/unit/run.sh" "$stage3" || fail=1
"$root/test/e2e/run.sh" "$stage3" || fail=1

if [ -z "$xlsrc" ]; then
  echo "skip [selfhost/xl] no xl source (--xl <dir> or XL_SOURCE)"
else
  # `xl` takes the nearest xlang.toml upward as the project, so a checkout inside this tree (CI puts
  # it in build/xlang) would be built as part of xlc. A copy in the work directory is not.
  mkdir -p "$work/xl" "$work/xlang"
  cp -R "$xlsrc/src" "$xlsrc/test" "$work/xlang/" || { echo "FAIL [selfhost/xl] cannot copy $xlsrc"; exit 1; }
  for f in xlang.toml xlang.lock; do [ ! -f "$xlsrc/$f" ] || cp "$xlsrc/$f" "$work/xlang/"; done
  xlsrc=$work/xlang
  xl=$work/xl/xl$exe
  if ! (cd "$xlsrc/src" && XLC=$(native "$stage3") xl build main.xl -o "$(native "$xl")") >"$work/xl.log" 2>&1; then
    echo "FAIL [selfhost/xl] stage 3 does not build xl"
    sed -n 1,40p "$work/xl.log"
    exit 1
  fi
  echo "ok   [selfhost/xl] stage 3 builds xl"
  if ! (cd "$root" && XLC=$(native "$stage3") "$xl" build src/main.xl -o "$(native "$work/xl/xlc$exe")") \
       >"$work/xl-xlc.log" 2>&1; then
    echo "FAIL [selfhost/xl-build] the new xl does not build xlc"
    sed -n 1,40p "$work/xl-xlc.log"
    exit 1
  fi
  if cmp -s "$work/xl/xlc$exe" "$stage3"; then
    echo "ok   [selfhost/xl-build] the new xl builds stage 3"
  else
    echo "FAIL [selfhost/xl-build] the xlc the new xl builds differs from stage 3"
    exit 1
  fi
  if bash "$xlsrc/test/run.sh" "$xl" "$stage3" "$std" >"$work/xl-test.log" 2>&1; then
    echo "ok   [selfhost/xl-test] $(tail -n 1 "$work/xl-test.log")"
  else
    grep -v '^ok ' "$work/xl-test.log"
    echo "FAIL [selfhost/xl-test] the new xl fails its tests"
    fail=1
  fi
fi

[ "$fail" = 0 ] || exit 1
if [ -n "$keep" ]; then
  mkdir -p "$(dirname "$keep")"
  cp "$stage3" "$keep" || { echo "FAIL [selfhost] cannot copy stage 3 to $keep"; exit 1; }
  echo "ok   [selfhost] stage 3 copied to $keep"
fi
