#!/bin/sh
# Native backend encoder tests on macOS: the x86 encoder and `__builtin_asm` assembler bytes and
# the arm32 T32 rewrite (any Mac) and the arm64 encoder words (Apple silicon) against the system
# assembler, then the arm64
# instruction selector on hand-built HIR modules linked with `cc` and run.
# The programs are built with the stdlib and run by the harness (docs/harness.md), with $XLC (the
# harness gives the released xlc when XLC is not set). Usage: bun tools/harness/main.ts native
set -e
here=$(cd "$(dirname "$0")" && pwd)
run() { bun "$here/../../tools/harness/main.ts" run "$@"; }
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
[ "$(uname -s)" = Darwin ] || { echo "skip: needs macOS"; exit 0; }

# x86: x86_encode.xl prints one instruction per line; both sides are compared one byte per line.
mkdir "$work/x86"
clang -c -arch x86_64 "$here/x86_encode.s" -o "$work/x86/encode.o"
otool -t "$work/x86/encode.o" | tail -n +3 | awk '{for(i=2;i<=NF;i++) print $i}' >"$work/x86/ref.txt"
run "$here/x86_encode.xl" | tr ' ' '\n' | grep . >"$work/x86/mine.txt"
diff "$work/x86/ref.txt" "$work/x86/mine.txt" && echo "ok   [native/x86_encode]"
# The `__builtin_asm` assembler the same way (x86_asm.s switches to 32-bit code with `.code32`).
clang -c -arch x86_64 "$here/x86_asm.s" -o "$work/x86/asm.o"
otool -t "$work/x86/asm.o" | tail -n +3 | awk '{for(i=2;i<=NF;i++) print $i}' >"$work/x86/asm-ref.txt"
run "$here/x86_asm.xl" | tr ' ' '\n' | grep . >"$work/x86/asm-mine.txt"
diff "$work/x86/asm-ref.txt" "$work/x86/asm-mine.txt" && echo "ok   [native/x86_asm]"

# arm32 T32: thumb.xl prints the halfwords of the A32 encoders' words rewritten by
# encode/thumb.xl; thumb.s is assembled for thumbv7 (ELF) and Xcode's llvm-objdump lists its
# halfwords.
mkdir "$work/thumb"
clang -c -target thumbv7-none-linux-gnueabihf "$here/thumb.s" -o "$work/thumb/thumb.o"
xcrun llvm-objdump -d "$work/thumb/thumb.o" |
  awk -F'\t' '/^ +[0-9a-f]+:/ {sub(/^ *[0-9a-f]+: */, "", $1); n=split($1,h," "); for(i=1;i<=n;i++) print h[i]}' \
  >"$work/thumb/ref.txt"
run "$here/thumb.xl" >"$work/thumb/mine.txt"
diff "$work/thumb/ref.txt" "$work/thumb/mine.txt" && echo "ok   [native/thumb]"

[ "$(uname -m)" = arm64 ] || { echo "skip: the arm64 checks need Apple silicon"; exit 0; }

clang -c -target arm64-apple-macos "$here/encode.s" -o "$work/encode.o"
otool -tj "$work/encode.o" | tail -n +3 | awk '{for(i=2;i<=NF;i++) print $i}' >"$work/ref.txt"
run "$here/encode.xl" >"$work/mine.txt"
diff "$work/ref.txt" "$work/mine.txt" && echo "ok   [native/encode]"

if [ -f "$here/isel.xl" ]; then
  run "$here/isel.xl" -- "$work"
  for o in "$work"/*.o; do
    [ -e "$o" ] || continue
    case $o in */encode.o) continue ;; esac
    cc "$o" -o "${o%.o}"
    set +e; "${o%.o}"; got=$?; set -e
    [ "$got" = 0 ] && echo "ok   [native/$(basename "${o%.o}")]" || { echo "FAIL [native/$(basename "${o%.o}")] exit $got"; exit 1; }
  done
fi
