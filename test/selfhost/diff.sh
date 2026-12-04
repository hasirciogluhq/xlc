#!/bin/bash
# Differential check of two builds of xlc from the same tree, A and B: test/selfhost/run.sh passes
# stage 1 (built by the released xlc) and stage 3 (built by this tree's own code generator). The two
# run the same source, so for every input they must exit the same, print the same and write the same
# bytes. A miscompile that only one code generator makes shows here, also one that the fixpoint of
# stages 2, 3 and 4 cannot see because it reproduces itself.
#
# The inputs, each run by A and by B in a directory of its own with the same relative output name:
#   e2e       every test/e2e/*.xl, no stdlib, `--emit obj` for every target in TARGETS
#   diag      every test/unit/diag program, `--check` (the diagnostics must be the same text)
#   unit      every test/unit/*.test.xl with the project's stdlib, `--emit obj` for the host
# With --digests, B also compiles src/main.xl with the project's stdlib for every target in
# COMPILER_TARGETS and the digests of the objects are written to FILE, one "<target> <sha256>" per
# line. CI compares the files of every
# runner: the same tree must compile to the same bytes for a target whatever host, CPU and code
# generator lineage made the compiler (diverse double-compiling).
#
#   test/selfhost/diff.sh [-j N] [--digests FILE] A B
#     -j N            run N inputs at once (default: one per CPU)
set -u
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)

# Every target xlc has a backend for, with and without an OS.
TARGETS="aarch64-apple-darwin x86_64-apple-darwin aarch64-unknown-linux-gnu x86_64-unknown-linux-gnu
  i686-unknown-linux-gnu armv7-unknown-linux-gnueabihf x86_64-pc-windows-msvc aarch64-pc-windows-msvc
  i686-pc-windows-msvc aarch64-unknown armv7-unknown x86_64-unknown i686-unknown"
# The targets the compiler itself is digested for: every target the tree builds for. A target here
# that the tree does not build for fails the run.
COMPILER_TARGETS="aarch64-apple-darwin x86_64-apple-darwin aarch64-unknown-linux-gnu
  x86_64-unknown-linux-gnu i686-unknown-linux-gnu x86_64-pc-windows-msvc aarch64-pc-windows-msvc
  i686-pc-windows-msvc"

sha() { if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1"; else shasum -a 256 "$1"; fi | cut -c1-64; }

# `diff.sh --one KIND FILE`: one input of the parent run, whose work directory and compilers are in
# the environment.
if [ "${1:-}" = --one ]; then
  kind=$2 file=$3
  std=()
  case "$kind" in unit | compiler) while IFS= read -r a; do std+=("$a"); done <"$DIFF_WORK/std-args" ;; esac
  # The directories of every input this call runs, made with one process: a process costs much
  # on Windows, so the two compiler runs and one `cmp` are nearly all an input starts.
  dirs=()
  case "$kind" in
    e2e) n=$(basename "$file" .xl); for t in $TARGETS; do dirs+=("$DIFF_WORK/a/e2e/$n/$t" "$DIFF_WORK/b/e2e/$n/$t"); done ;;
    diag) n=${file#"$root/test/unit/diag/"}; dirs+=("$DIFF_WORK/a/diag/${n%.xl}" "$DIFF_WORK/b/diag/${n%.xl}") ;;
    unit) n=$(basename "$file" .test.xl); dirs+=("$DIFF_WORK/a/unit/$n" "$DIFF_WORK/b/unit/$n") ;;
    compiler) dirs+=("$DIFF_WORK/b/compiler/$file") ;;
  esac
  mkdir -p "${dirs[@]}"
  # run SIDE ID ARGS...: the compiler of SIDE in its own directory; leaves err and out.o there and
  # its exit status in rc_a or rc_b.
  rc_a=0 rc_b=0
  run() {
    local side=$1 id=$2 x d
    shift 2
    if [ "$side" = a ]; then x=$DIFF_A; else x=$DIFF_B; fi
    d="$DIFF_WORK/$side/$id"
    cd "$d" || exit 1
    "$x" "$@" >err 2>&1
    eval "rc_$side=\$?"
    cd "$DIFF_WORK" || exit 1
  }
  # same ID: A and B agree on the input.
  fail=0
  same() {
    local a="$DIFF_WORK/a/$1" b="$DIFF_WORK/b/$1" oa=no ob=no why=
    [ -f "$a/out.o" ] && oa=yes
    [ -f "$b/out.o" ] && ob=yes
    if [ "$rc_a" != "$rc_b" ]; then why="exit $rc_a vs $rc_b"
    elif { [ -s "$a/err" ] || [ -s "$b/err" ]; } && ! cmp -s "$a/err" "$b/err"; then why="the messages differ"
    elif [ "$oa" != "$ob" ]; then why="only one wrote an object"
    elif [ "$oa" = yes ] && ! cmp -s "$a/out.o" "$b/out.o"; then why="the objects differ"
    fi
    if [ -n "$why" ]; then
      echo "FAIL [selfhost/diff/$1] $why"
      diff "$a/err" "$b/err" | sed -n 1,20p
      fail=1
    fi
  }
  case "$kind" in
    e2e)
      for t in $TARGETS; do
        for side in a b; do run $side "e2e/$n/$t" "$file" --emit obj --target "$t" -o out.o; done
        same "e2e/$n/$t"
      done ;;
    diag)
      for side in a b; do run $side "diag/${n%.xl}" "$file" --check; done
      same "diag/${n%.xl}" ;;
    unit)
      for side in a b; do run $side "unit/$n" "$file" "${std[@]}" --emit obj -o out.o; done
      same "unit/$n" ;;
    compiler)
      t=$file
      run b "compiler/$t" "$root/src/main.xl" "${std[@]}" --emit obj --target "$t" -o out.o
      d="$DIFF_WORK/b/compiler/$t"
      if [ "$rc_b" = 0 ] && [ -f "$d/out.o" ]; then
        echo "$t $(sha "$d/out.o")" >"$DIFF_WORK/digest-$t"
      else
        echo "FAIL [selfhost/compiler/$t] B does not build the tree for $t"
        sed -n 1,20p "$d/err"
        fail=1
      fi ;;
  esac
  exit $fail
fi

jobs=
digests=
while [ $# -gt 0 ]; do
  case "$1" in
    -j) jobs=$2; shift 2 ;;
    --digests) digests=$2; shift 2 ;;
    *) break ;;
  esac
done
[ $# = 2 ] || { echo "usage: $0 [-j N] [--digests FILE] A B" >&2; exit 2; }
abs() { case "$1" in */*) echo "$(cd "$(dirname "$1")" && pwd)/$(basename "$1")" ;; *) command -v "$1" ;; esac; }
DIFF_A=$(abs "$1")
DIFF_B=$(abs "$2")
[ -z "$digests" ] || digests="$(cd "$(dirname "$digests")" && pwd)/$(basename "$digests")"
if [ -z "$jobs" ]; then
  jobs=${NUMBER_OF_PROCESSORS:-$(getconf _NPROCESSORS_ONLN 2>/dev/null || echo 2)}
fi
DIFF_WORK=$(mktemp -d)
trap 'rm -rf "$DIFF_WORK"' EXIT
export DIFF_A DIFF_B DIFF_WORK

# The stdlib and module flags `xl build` passes for this project, one per line.
json=$(cd "$root" && xl env --json src/main.xl) || { echo "FAIL [selfhost/diff] xl env"; exit 1; }
list=${json#*\"arguments\":[}
list=${list%%]*}
rest=${list#\"}
rest=${rest%\"}
: >"$DIFF_WORK/std-args"
while [ -n "$rest" ]; do
  case "$rest" in
    *'","'*) a=${rest%%'","'*}; rest=${rest#*'","'} ;;
    *) a=$rest; rest= ;;
  esac
  printf '%s\n' "${a//\\\\/\\}" >>"$DIFF_WORK/std-args"
done

# The inputs, "KIND FILE" per line; the slow ones first so that they do not end the run alone.
{
  if [ -n "$digests" ]; then for t in $COMPILER_TARGETS; do echo "compiler $t"; done; fi
  for f in "$root"/test/unit/*.test.xl; do echo "unit $f"; done
  for f in "$root"/test/e2e/*.xl; do echo "e2e $f"; done
  for f in "$root"/test/unit/diag/*.xl "$root"/test/unit/diag/*/*.xl; do [ -f "$f" ] && echo "diag $f"; done
} >"$DIFF_WORK/inputs"
count=$(wc -l <"$DIFF_WORK/inputs" | tr -d ' ')

# xargs runs `--one` for each line, $jobs at a time; its status is not 0 when one of them failed.
tr '\n' '\0' <"$DIFF_WORK/inputs" | xargs -0 -n 1 -P "$jobs" sh -c 'set -f; exec bash "$0" --one $1' "$0" \
  >"$DIFF_WORK/out" 2>&1
status=$?
cat "$DIFF_WORK/out"
if [ "$status" != 0 ] || grep -q '^FAIL' "$DIFF_WORK/out"; then
  echo "FAIL [selfhost/diff] A and B disagree"
  exit 1
fi
if [ -n "$digests" ]; then
  for t in $COMPILER_TARGETS; do cat "$DIFF_WORK/digest-$t" || exit 1; done >"$digests" ||
    { echo "FAIL [selfhost/diff] no digest of every compiler target"; exit 1; }
  echo "ok   [selfhost/digests] the compiler for $(echo $COMPILER_TARGETS | wc -w | tr -d ' ') targets"
fi
echo "ok   [selfhost/diff] A and B agree on $count inputs"
