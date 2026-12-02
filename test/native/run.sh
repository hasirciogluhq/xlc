#!/bin/sh
# Native backend encoder tests on macOS: the x86 encoder and `__builtin_asm` assembler bytes (any
# Mac) and the arm64 encoder words (Apple silicon) against the system assembler, then the arm64
# instruction selector on hand-built HIR modules linked with `cc` and run.
# Needs `xl` on PATH. Usage: test/native/run.sh
set -e
here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
[ "$(uname -s)" = Darwin ] || { echo "skip: needs macOS"; exit 0; }

# x86: x86_encode.xl prints one instruction per line; both sides are compared one byte per line.
mkdir "$work/x86"
clang -c -arch x86_64 "$here/x86_encode.s" -o "$work/x86/encode.o"
otool -t "$work/x86/encode.o" | tail -n +3 | awk '{for(i=2;i<=NF;i++) print $i}' >"$work/x86/ref.txt"
xl run "$here/x86_encode.xl" | tr ' ' '\n' | grep . >"$work/x86/mine.txt"
diff "$work/x86/ref.txt" "$work/x86/mine.txt" && echo "ok   [native/x86_encode]"
# The `__builtin_asm` assembler the same way (x86_asm.s switches to 32-bit code with `.code32`).
clang -c -arch x86_64 "$here/x86_asm.s" -o "$work/x86/asm.o"
otool -t "$work/x86/asm.o" | tail -n +3 | awk '{for(i=2;i<=NF;i++) print $i}' >"$work/x86/asm-ref.txt"
xl run "$here/x86_asm.xl" | tr ' ' '\n' | grep . >"$work/x86/asm-mine.txt"
diff "$work/x86/asm-ref.txt" "$work/x86/asm-mine.txt" && echo "ok   [native/x86_asm]"

[ "$(uname -m)" = arm64 ] || { echo "skip: the arm64 checks need Apple silicon"; exit 0; }

clang -c -target arm64-apple-macos "$here/encode.s" -o "$work/encode.o"
otool -tj "$work/encode.o" | tail -n +3 | awk '{for(i=2;i<=NF;i++) print $i}' >"$work/ref.txt"
xl run "$here/encode.xl" >"$work/mine.txt"
diff "$work/ref.txt" "$work/mine.txt" && echo "ok   [native/encode]"

if [ -f "$here/isel.xl" ]; then
  xl run "$here/isel.xl" -- "$work"
  for o in "$work"/*.o; do
    [ -e "$o" ] || continue
    case $o in */encode.o) continue ;; esac
    cc "$o" -o "${o%.o}"
    set +e; "${o%.o}"; got=$?; set -e
    [ "$got" = 0 ] && echo "ok   [native/$(basename "${o%.o}")]" || { echo "FAIL [native/$(basename "${o%.o}")] exit $got"; exit 1; }
  done
fi
