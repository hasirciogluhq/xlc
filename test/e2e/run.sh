#!/bin/bash
# End-to-end tests of the compiler binary itself, on the host it runs on: everything that depends on the
# operating system or the CPU.
#   test/e2e/run.sh [path/to/xlc]        (default: $XLC, else `xlc` on PATH)
#
# 1. The binary starts and reports XLC_VERSION (src/session/session.xl), and links only against the OS itself: a
#    release is copied to machines that have none of the build machine's packages (a Homebrew `libz3.dylib`
#    that is missing there makes `xlc --version` abort with a dyld error).
# 2. It builds, links and runs native programs: each *.xl here is compiled with no stdlib and started.
# 3. It writes an object file for every target it supports, whatever the host is.
# 4. `-o -` streams every text and binary output to stdout instead of creating a file named `-`.
set -u
here=$(cd "$(dirname "$0")" && pwd)
xlc=${1:-${XLC:-xlc}}
# A relative path is made absolute: section 4 runs the compiler from inside the work directory.
case "$xlc" in */*) xlc="$(cd "$(dirname "$xlc")" && pwd)/$(basename "$xlc")" ;; esac
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
pass=0; fail=0

case "$(uname -s)" in
  Darwin) os=macos ;;
  Linux) os=linux ;;
  MINGW* | MSYS* | CYGWIN*) os=windows ;;
  *) echo "FAIL [e2e] unsupported OS $(uname -s)"; exit 1 ;;
esac
exe=; [ "$os" = windows ] && exe=.exe

ok()  { echo "ok   [e2e/$1]"; pass=$((pass + 1)); }
bad() { echo "FAIL [e2e/$1] $2"; fail=$((fail + 1)); }

# --- 1. the binary --------------------------------------------------------------------------------------
declared=$(sed -n 's/^export const XLC_VERSION: str = "\(.*\)"$/\1/p' "$here/../../src/session/session.xl")
reported=$("$xlc" --version 2>&1)
if [ "$reported" = "$declared" ]; then ok "version"; else bad "version" "reports '$reported', src/session/session.xl declares '$declared'"; fi

# Dynamic libraries the binary needs, one per line; empty when the platform tool is missing.
neededLibraries() {
  local bin
  bin=$(command -v "$xlc" || echo "$xlc")
  case "$os" in
    macos) otool -L "$bin" | tail -n +2 | awk '{ print $1 }' ;;
    linux) readelf -d "$bin" | sed -n 's/.*(NEEDED).*\[\(.*\)\]/\1/p' ;;
    windows) command -v dumpbin >/dev/null && dumpbin //dependents "$bin" | awk '/\.dll$/ { print $1 }' ;;
  esac
}
# What the OS itself provides. Anything else is a package of the build machine.
systemLibrary() {
  case "$os:$1" in
    macos:/usr/lib/* | macos:/System/*) return 0 ;;
    linux:libc.so.* | linux:libm.so.* | linux:libdl.so.* | linux:libpthread.so.* | linux:librt.so.* | linux:libutil.so.*) return 0 ;;
    linux:ld-linux-* | linux:libz.so.*) return 0 ;;   # zlib is part of every distribution's base system
    windows:[Kk][Ee][Rr][Nn][Ee][Ll]32.[Dd][Ll][Ll] | windows:[Aa][Dd][Vv][Aa][Pp][Ii]32.[Dd][Ll][Ll]) return 0 ;;
    windows:[Ss][Hh][Ee][Ll][Ll]32.[Dd][Ll][Ll] | windows:[Oo][Ll][Ee]32.[Dd][Ll][Ll] | windows:[Ww][Ss]2_32.[Dd][Ll][Ll]) return 0 ;;
    windows:[Vv][Ee][Rr][Ss][Ii][Oo][Nn].[Dd][Ll][Ll] | windows:[Nn][Tt][Dd][Ll][Ll].[Dd][Ll][Ll] | windows:[Uu][Cc][Rr][Tt][Bb][Aa][Ss][Ee].[Dd][Ll][Ll]) return 0 ;;
    windows:[Aa][Pp][Ii]-[Mm][Ss]-[Ww][Ii][Nn]-*) return 0 ;;
    windows:[Vv][Cc][Rr][Uu][Nn][Tt][Ii][Mm][Ee]140*.[Dd][Ll][Ll] | windows:[Mm][Ss][Vv][Cc][Pp]140*.[Dd][Ll][Ll]) return 0 ;;
  esac
  return 1
}
foreign=
while read -r lib; do
  [ -n "$lib" ] && ! systemLibrary "$lib" && foreign="$foreign $lib"
done < <(neededLibraries)
if [ -z "$foreign" ]; then ok "links-only-system-libraries"; else bad "links-only-system-libraries" "needs$foreign"; fi

# --- 2. native programs ---------------------------------------------------------------------------------
# name | expected exit code | expected stdout (a `grep -F` substring) | runs on Windows | compiler flags
programs=(
  "exit|42||1|"
  "write|0|xlc e2e write|0|"
  "syscall_registers|0|xlc e2e registers|0|-O2"
  "packs|0||1|"
  "lazy_methods|0||1|"
  "impl_calls|0||1|"
  "layout_queries|0||1|"
  "generic_methods|0||1|"
  "overloads|0||1|"
  "type_aliases|0||1|"
  "imported_enums|0||1|"
)
for row in "${programs[@]}"; do
  IFS='|' read -r name code want on_windows flags <<<"$row"
  [ "$os" = windows ] && [ "$on_windows" = 0 ] && { echo "skip [e2e/$name] not on Windows"; continue; }
  # shellcheck disable=SC2086 # the flags column is a list of words
  if ! "$xlc" "$here/$name.xl" $flags -o "$work/$name$exe" 2>"$work/$name.err"; then
    bad "$name" "build"; cat "$work/$name.err"; continue
  fi
  out=$("$work/$name$exe" 2>&1); got=$?
  if [ "$got" != "$code" ]; then bad "$name" "exit $got, want $code"; echo "$out"
  elif [ -n "$want" ] && ! grep -qF "$want" <<<"$out"; then bad "$name" "stdout lacks '$want'"; echo "$out"
  else ok "$name"; fi
done

# --- 2b. the C convention -------------------------------------------------------------------------------
# c_abi.xl and its C peer c_abi.c pass structs by value both ways; the peer is built by the host C
# compiler (clang-cl on Windows, `$CC` or `cc` elsewhere) without libc and linked into the program.
if [ "$os" = windows ]; then cc_cmd=clang-cl; else cc_cmd=${CC:-cc}; fi
if ! command -v "$cc_cmd" >/dev/null 2>&1; then
  echo "skip [e2e/c_abi] no C compiler ($cc_cmd)"
else
  if [ "$os" = windows ]; then
    peer=c_abi_peer.obj
    (cd "$work" && clang-cl -nologo -O2 -GS- -Zl -c -Fo"$peer" -- "$here/c_abi.c") >"$work/c_abi.err" 2>&1
  else
    peer=c_abi_peer.o
    "$cc_cmd" -O2 -fPIC -fno-stack-protector -c "$here/c_abi.c" -o "$work/$peer" >"$work/c_abi.err" 2>&1
  fi
  if [ $? != 0 ]; then bad "c_abi" "C peer"; cat "$work/c_abi.err"
  elif ! "$xlc" "$here/c_abi.xl" "$work/$peer" --allow W0301 -o "$work/c_abi$exe" 2>"$work/c_abi.err"; then
    bad "c_abi" "build"; cat "$work/c_abi.err"
  else
    "$work/c_abi$exe"; got=$?
    if [ "$got" = 0 ]; then ok "c_abi"; else bad "c_abi" "call $got came back wrong (see c_abi.xl, c_abi.c)"; fi
  fi
fi

# --- 3. every target ------------------------------------------------------------------------------------
for target in aarch64-apple-darwin aarch64-unknown-linux-gnu aarch64-unknown armv7-unknown-linux-gnueabihf armv7-unknown \
    aarch64-pc-windows-msvc aarch64-windows; do
  if "$xlc" "$here/object.xl" --emit=obj --target "$target" -o "$work/t-$target.o" 2>"$work/t.err" && [ -s "$work/t-$target.o" ]; then
    # A malformed object fails here: llvm-readobj (any format) must read its symbols without an error.
    if command -v llvm-readobj >/dev/null 2>&1 && ! llvm-readobj --symbols "$work/t-$target.o" >"$work/t.err" 2>&1; then
      bad "object-$target" "malformed object"; tail -3 "$work/t.err"
    elif command -v nm >/dev/null 2>&1 && [ "$target" = aarch64-apple-darwin ] && ! nm "$work/t-$target.o" >"$work/t.err" 2>&1; then
      bad "object-$target" "nm rejects it"; tail -3 "$work/t.err"
    else
      ok "object-$target"
    fi
  else
    bad "object-$target" "no object file"; cat "$work/t.err"
  fi
done
# The COFF object must read back as ARM64 with its data relocation.
if command -v llvm-readobj >/dev/null 2>&1; then
  if llvm-readobj --file-headers -r "$work/t-aarch64-pc-windows-msvc.o" 2>&1 | grep -q "IMAGE_FILE_MACHINE_ARM64" &&
     llvm-readobj -r "$work/t-aarch64-pc-windows-msvc.o" 2>&1 | grep -q "IMAGE_REL_ARM64_ADDR64 answer"; then
    ok "coff-readobj"
  else
    bad "coff-readobj" "not an ARM64 COFF object with the ADDR64 relocation of answer"
  fi
else
  echo "skip [e2e/coff-readobj] no llvm-readobj"
fi

# --- 3c. Windows arm64 from any host --------------------------------------------------------------------
# `lld-link` links the programs without the CRT (`mainCRTStartup`, kernel32 `ExitProcess` through an import
# library made by `llvm-dlltool`). The image must be an ARM64 PE that imports ExitProcess. Running it needs
# Windows on Arm: on Windows the programs run with their exit codes; elsewhere that part is skipped.
if ! command -v lld-link >/dev/null 2>&1 || ! command -v llvm-dlltool >/dev/null 2>&1; then
  echo "skip [e2e/windows-arm64] no lld-link or llvm-dlltool"
else
  for row in "exit|42" "packs|0"; do
    IFS='|' read -r name code <<<"$row"
    bin="$work/win-$name.exe"
    if ! "$xlc" "$here/$name.xl" --target aarch64-pc-windows-msvc -o "$bin" 2>"$work/w.err"; then
      bad "aarch64-windows/$name" "build"; cat "$work/w.err"; continue
    fi
    if command -v llvm-readobj >/dev/null 2>&1 &&
       ! { llvm-readobj --file-headers "$bin" | grep -q "IMAGE_FILE_MACHINE_ARM64" &&
           llvm-readobj --coff-imports "$bin" | grep -q "ExitProcess"; }; then
      bad "aarch64-windows/$name" "not an ARM64 PE importing ExitProcess"; continue
    fi
    if [ "$os" = windows ] && [ "$(uname -m)" = aarch64 -o "$(uname -m)" = arm64 ]; then
      "$bin"; got=$?
      if [ "$got" = "$code" ]; then ok "aarch64-windows/$name"; else bad "aarch64-windows/$name" "exit $got, want $code"; fi
    else
      ok "aarch64-windows/$name (linked; run skipped: needs Windows on Arm)"
    fi
  done
fi

# --- 3b. Linux arm64 and arm32 from any host -------------------------------------------------------------
# The Linux and generic-OS targets cross-build static programs (own `_start`, raw syscalls, `ld.lld`)
# and run them in a linux/arm64 or linux/arm/v7 container. Each binary is the container's command itself: under
# OrbStack the first exec from a shell inside a fresh bind mount can fail with "not found".
linux_programs=("exit|42|" "write|0|xlc e2e write" "packs|0|")
if ! command -v docker >/dev/null 2>&1 || ! docker info >/dev/null 2>&1; then
  echo "skip [e2e/linux-arm64] no docker"
elif ! command -v ld.lld >/dev/null 2>&1; then
  echo "skip [e2e/linux-arm64] no ld.lld"
else
  for target in aarch64-unknown-linux-gnu aarch64-unknown armv7-unknown-linux-gnueabihf armv7-unknown; do
    platform=linux/arm64
    case "$target" in armv7*) platform=linux/arm/v7 ;; esac
    for row in "${linux_programs[@]}"; do
      IFS='|' read -r name code want <<<"$row"
      bin="$work/linux-$target-$name"
      if ! "$xlc" "$here/$name.xl" --target "$target" -o "$bin" 2>"$work/l.err"; then
        bad "$target/$name" "build"; cat "$work/l.err"; continue
      fi
      out=$(docker run --rm --platform "$platform" -v "$work":/w busybox "/w/$(basename "$bin")" 2>&1); got=$?
      if [ "$got" != "$code" ]; then bad "$target/$name" "exit $got, want $code"; echo "$out"
      elif [ -n "$want" ] && ! grep -qF "$want" <<<"$out"; then bad "$target/$name" "stdout lacks '$want'"; echo "$out"
      else ok "$target/$name"; fi
    done
  done
fi

# --- 4. stdout ------------------------------------------------------------------------------------------
for row in "header|XLANG_OBJECT_H" "obj|answer"; do
  IFS='|' read -r emit want <<<"$row"
  (cd "$work" && "$xlc" "$here/object.xl" --emit=$emit -o - >"$work/stdout.out" 2>&1)
  if [ -e "$work/-" ]; then bad "stdout-$emit" "wrote a file named '-'"; rm -f "$work/-"
  elif ! grep -aqF "$want" "$work/stdout.out"; then bad "stdout-$emit" "no output"; head -c 400 "$work/stdout.out"
  else ok "stdout-$emit"; fi
done

echo "e2e: $pass passed, $fail failed"
[ "$fail" = 0 ]
