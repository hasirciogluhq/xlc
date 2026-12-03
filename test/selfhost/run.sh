#!/bin/bash
# Self-host check: the compiler under test builds xlc from this tree (stage 2), stage 2 builds it
# again (stage 3), and stage 3 once more (stage 4). Stage 2 already runs code this tree generated,
# so stages 2, 3 and 4 must be the same bytes, and stage 3 must pass the e2e tests.
#   test/selfhost/run.sh [path/to/xlc]        (default: $XLC, else `xlc` on PATH)
# The stdlib and module flags are the ones `xl build` passes for this project (`xl env --json`).
# CI runs it on every runner that has the `xl` tool. The byte comparison needs a linker that does
# not stamp the time into the image: the driver passes /Brepro to lld-link for that.
set -u
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
xlc=${1:-${XLC:-xlc}}
case "$xlc" in */*) xlc="$(cd "$(dirname "$xlc")" && pwd)/$(basename "$xlc")" ;; esac
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
exe=
case "$(uname -s)" in MINGW* | MSYS* | CYGWIN*) exe=.exe ;; esac

# The "arguments" array of `xl env --json`: "a","b",... split at `","`, `\\` unescaped.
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
  args+=("${a//\\\\/\\}")
done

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

if cmp -s "$work/stage2/xlc$exe" "$work/stage3/xlc$exe" && cmp -s "$work/stage3/xlc$exe" "$work/stage4/xlc$exe"; then
  echo "ok   [selfhost/fixpoint]"
else
  echo "FAIL [selfhost/fixpoint] stages 2, 3 and 4 differ"
  exit 1
fi

"$root/test/e2e/run.sh" "$work/stage3/xlc$exe"
