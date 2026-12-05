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
# 5. `--dump-layout` prints the layouts of the program.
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
# Windows on Arm: Git Bash may itself run under x64 emulation there and report x86_64, so the
# machine's own architecture is read from the registry, which emulation does not change.
win_arm=no
if [ "$os" = windows ]; then
  case "$(uname -m)" in aarch64 | arm64) win_arm=yes ;; esac
  MSYS2_ARG_CONV_EXCL='*' reg query 'HKLM\SYSTEM\CurrentControlSet\Control\Session Manager\Environment' \
    /v PROCESSOR_ARCHITECTURE 2>/dev/null | grep -q ARM64 && win_arm=yes
fi

ok()  { echo "ok   [e2e/$1]"; pass=$((pass + 1)); }
bad() { echo "FAIL [e2e/$1] $2"; fail=$((fail + 1)); }

# On Windows: builds c_abi.xl for the PE target $1 with a clang-cl peer and runs it (exit 0, or the
# number of the call that came back wrong).
winCabi() {
  local target=$1 dir="$work/cabi-$1"
  mkdir -p "$dir"
  if ! (cd "$dir" && clang-cl --target="$target" -nologo -O2 -GS- -Zl -c -Fopeer.obj -- "$here/c_abi.c") \
       >"$work/c_abi.err" 2>&1; then
    bad "c_abi/$target" "C peer"; cat "$work/c_abi.err"
  elif ! "$xlc" "$here/c_abi.xl" "$dir/peer.obj" --allow W0301 --target "$target" -o "$dir/c_abi.exe" \
       2>"$work/c_abi.err"; then
    bad "c_abi/$target" "build"; cat "$work/c_abi.err"
  else
    "$dir/c_abi.exe"; got=$?
    if [ "$got" = 0 ]; then ok "c_abi/$target"; else bad "c_abi/$target" "call $got came back wrong"; fi
  fi
}

# True when Docker can run a container of `platform` (linux/arm64, linux/amd64, ...) here: natively or
# through an emulator (binfmt qemu). The rows of a platform it cannot run are skipped, not failed: a
# GitHub runner has no emulator unless the workflow installs one, and Windows runs no Linux containers.
docker_yes=" "; docker_no=" "
dockerRuns() {
  case "$docker_yes" in *" $1 "*) return 0 ;; esac
  case "$docker_no" in *" $1 "*) return 1 ;; esac
  if docker run --rm --platform "$1" busybox true >/dev/null 2>&1; then
    docker_yes="$docker_yes$1 "; return 0
  fi
  docker_no="$docker_no$1 "; echo "skip [e2e/docker] cannot run $1 containers here"; return 1
}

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
  "layout_queries|0||1|"
  "layout_attrs|0||1|"
  "many_args|0||1|"
  "atomics|0||1|"
  "float_to_int64|0||1|"
  "int64_to_float|0||1|"
  "const_globals|0||1|"
  "f32_ops|0||1|"
  "init_hooks|0||1|"
  "inline_asm|0||1|"
  "asm_widths|0||1|"
  "try_leave|0||1|"
  "try_panic|0||1|"
  "entry_args|0||1|"
  "new_init|0||1|"
  "nested_literals|0||1|"
  "syscall_shadow|0||1|"
  "literal_bitnot|0||1|"
  "c_names|0||1|"
  "asm_clobbers|0||1|"
  "reg_locals|0||1|"
  "config_values|0||1|-D port=4433 -D tag=xl -D fast"
  "incremental|42||1|--incremental"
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

# --- 2e. a lowering error in an executable build ------------------------------------------------------
# The build prints the diagnostic, exits 1 and writes no executable (lower_error.xl).
rm -f "$work/lower_error$exe"
"$xlc" "$here/lower_error.xl" -o "$work/lower_error$exe" >"$work/lower_error.out" 2>&1; got=$?
if [ "$got" != 1 ]; then bad "lower_error" "exit $got, want 1"; cat "$work/lower_error.out"
elif ! grep -qF "error[E0709]" "$work/lower_error.out"; then bad "lower_error" "no E0709 diagnostic"; cat "$work/lower_error.out"
elif [ -e "$work/lower_error$exe" ]; then bad "lower_error" "an executable was written"
else ok "lower_error"; fi

# --- 2f. compile-time evaluation on a 1 MB stack --------------------------------------------------------
# The interpreter recursed on the host stack, so `deep()` in ct_failed.xl crashed the compiler on
# Windows (a 1 MB main stack) before its 512-call limit. With a 1 MB stack the check exits 1 with
# every E0783. Skipped where `ulimit -s` cannot be set; Windows has the 1 MB stack by default.
if (ulimit -s 1024) 2>/dev/null; then
  (ulimit -s 1024; "$xlc" --check "$here/../unit/diag/ct_failed.xl") >"$work/ct_stack.out" 2>&1; got=$?
else
  "$xlc" --check "$here/../unit/diag/ct_failed.xl" >"$work/ct_stack.out" 2>&1; got=$?
fi
n=$(grep -c "^error\[E0783\]" "$work/ct_stack.out")
if [ "$got" != 1 ]; then bad "ct_stack" "exit $got, want 1"; tail -5 "$work/ct_stack.out"
elif [ "$n" != 7 ]; then bad "ct_stack" "$n E0783 diagnostics, want 7"
else ok "ct_stack"; fi

# --- 2h. units: `--emit=unit` of a module root, and a program built with `--unit` -----------------------
# unit_main.xl reads test/e2e/unitlib from its unit and links the unit's objects (the library's hook, a
# generic instance made by the program, a method and an interface call; exit 0). A unit built with other
# defines is refused.
mkdir -p "$work/unit"
if ! "$xlc" --emit=unit unitlib --module-root unitlib="$here/unitlib" -o "$work/unit/unitlib.xlu" 2>"$work/unit.err" ||
   ! "$xlc" "$here/unit_main.xl" --unit unitlib="$work/unit/unitlib.xlu" -o "$work/unit/main$exe" 2>"$work/unit.err"; then
  bad "unit" "build"; cat "$work/unit.err"
else
  "$work/unit/main$exe"; got=$?
  if [ "$got" != 0 ]; then bad "unit" "exit $got, want 0"
  elif "$xlc" "$here/unit_main.xl" --unit unitlib="$work/unit/unitlib.xlu" -DunitOther=1 -o "$work/unit/other$exe" \
       2>"$work/unit.err"; then bad "unit" "a unit of another configuration was accepted"
  elif ! grep -qF "another configuration" "$work/unit.err"; then bad "unit" "no configuration error"; cat "$work/unit.err"
  else ok "unit"; fi
fi
# `--previous`: after a change to one module of a copy of unitlib, a unit built with the old unit as
# `--previous` is the same file as one built without it. The change is to the body of `twice`, so
# the compile-time result `CUBE2` the old unit holds must not be taken.
cp -R "$here/unitlib" "$work/unit/lib"
if ! "$xlc" --emit=unit unitlib --module-root unitlib="$work/unit/lib" -o "$work/unit/old.xlu" 2>"$work/unit.err"; then
  bad "unit-previous" "build"; cat "$work/unit.err"
else
  sed -e 's/return x \* 2/return x + x + 1/' "$here/unitlib/part.xl" >"$work/unit/lib/part.xl"
  printf '\nexport fn unitExtra() -> i32 { return 1 }\n' >>"$work/unit/lib/part.xl"
  if ! "$xlc" --emit=unit unitlib --module-root unitlib="$work/unit/lib" -o "$work/unit/fresh.xlu" 2>"$work/unit.err" ||
     ! "$xlc" --emit=unit unitlib --module-root unitlib="$work/unit/lib" --previous "$work/unit/old.xlu" \
         -o "$work/unit/new.xlu" 2>"$work/unit.err"; then bad "unit-previous" "build"; cat "$work/unit.err"
  elif ! cmp -s "$work/unit/fresh.xlu" "$work/unit/new.xlu"; then bad "unit-previous" "differs from a unit built without --previous"
  else ok "unit-previous"; fi
fi

# --- 2i. --incremental: one object per module, reused while its module and the compiler are the same ---
# The HIR builder set no module on functions and globals, so the root object held the whole program;
# and the cache key did not name the compiler build, so an object another build wrote was reused. A
# copy of the compiler with one more byte is another build.
inc="$work/inc"
mkdir -p "$inc/src/lib" "$inc/cache"
cp "$here/incremental.xl" "$inc/src/" && cp "$here/lib/counter.xl" "$inc/src/lib/"
incBuild() { # compiler, then the object count the cache must hold afterwards
  if ! "$1" "$inc/src/incremental.xl" --incremental --cache-dir "$inc/cache" -o "$inc/p$exe" 2>"$work/inc.err"; then
    bad "incremental/$3" "build"; cat "$work/inc.err"; return 1
  fi
  out=$("$inc/p$exe" 2>&1); got=$?
  if [ "$got" != 42 ]; then bad "incremental/$3" "exit $got, want 42"; echo "$out"; return 1; fi
  count=$(find "$inc/cache" -type f | wc -l | tr -d ' ')
  if [ "$count" != "$2" ]; then bad "incremental/$3" "$count objects in the cache, want $2"; ls "$inc/cache"; return 1; fi
  return 0
}
if incBuild "$xlc" 2 modules; then
  ok "incremental/modules"
  # Unchanged: nothing is written again (the objects keep the old time stamp).
  find "$inc/cache" -type f -exec touch -t 200001010000 {} +
  if incBuild "$xlc" 2 reuse; then
    if [ -n "$(find "$inc/cache" -type f -newermt 2001-01-01)" ]; then bad "incremental/reuse" "an object was written again"
    else ok "incremental/reuse"; fi
  fi
  # The root changed: its object is new, the library's object is reused.
  echo "// changed" >>"$inc/src/incremental.xl"
  if incBuild "$xlc" 3 root-change; then
    if [ -n "$(find "$inc/cache" -type f -name 'lib.counter-*' -newermt 2001-01-01)" ]; then
      bad "incremental/root-change" "the library object was written again"
    else ok "incremental/root-change"; fi
  fi
  # Another build of the compiler writes its own objects.
  cp "$xlc" "$inc/xlc-other$exe" && printf 'x' >>"$inc/xlc-other$exe"
  incBuild "$inc/xlc-other$exe" 5 other-compiler && ok "incremental/other-compiler"
fi
# A change to a body writes the objects of its module and of the root again, not those of the
# modules that import it; a change to a declaration writes them too (src/cli/incremental.xl).
body="$work/incbody"
mkdir -p "$body/src/lib" "$body/cache"
cp "$here/inc_body.xl" "$body/src/" && cp "$here/lib/body_user.xl" "$here/lib/body_leaf.xl" "$body/src/lib/"
bodyBuild() { # the object count the cache must hold afterwards, then the step name
  if ! "$xlc" "$body/src/inc_body.xl" --incremental --cache-dir "$body/cache" -o "$body/p$exe" 2>"$work/inc.err"; then
    bad "incremental/$2" "build"; cat "$work/inc.err"; return 1
  fi
  "$body/p$exe"; got=$?
  if [ "$got" != 42 ]; then bad "incremental/$2" "exit $got, want 42"; return 1; fi
  count=$(find "$body/cache" -type f | wc -l | tr -d ' ')
  if [ "$count" != "$1" ]; then bad "incremental/$2" "$count objects in the cache, want $1"; ls "$body/cache"; return 1; fi
  return 0
}
if bodyBuild 3 body; then
  find "$body/cache" -type f -exec touch -t 200001010000 {} +
  sed -e 's/return 41/return 40 + 1/' "$here/lib/body_leaf.xl" >"$body/src/lib/body_leaf.xl"
  if bodyBuild 5 body-change; then
    if [ -n "$(find "$body/cache" -type f -name 'lib.body_user-*' -newermt 2001-01-01)" ]; then
      bad "incremental/body-change" "the object of the importer was written again"
    else ok "incremental/body-change"; fi
  fi
  printf '\nexport fn extra() -> i32 {\n    return 0\n}\n' >>"$body/src/lib/body_leaf.xl"
  if bodyBuild 8 declaration-change; then
    if [ -z "$(find "$body/cache" -type f -name 'lib.body_user-*' -newermt 2001-01-01)" ]; then
      bad "incremental/declaration-change" "the object of the importer was not written again"
    else ok "incremental/declaration-change"; fi
  fi
fi

# --- 2n. argv on a real command line, with the stdlib ---------------------------------------------------
# std_args.xl is built with `--import std` and started with four arguments a shell must quote. On Windows
# the stdlib's `register(args)` role splits GetCommandLineW; elsewhere the kernel passes the vector. The
# stdlib is XLANG_STD (CI sets it), else the one `xl env` names for this project; with neither it skips.
stdDir=${XLANG_STD:-}
if [ -z "$stdDir" ] && command -v xl >/dev/null 2>&1; then
  stdDir=$(cd "$here/../.." && xl env --json 2>/dev/null | sed -n 's/.*"std":"\([^"]*\)".*/\1/p')
fi
if [ -z "$stdDir" ] || [ ! -d "$stdDir" ]; then
  echo "skip [e2e/std_args] no stdlib (XLANG_STD or xl env)"
else
  bin="$work/std_args$exe"
  if ! "$xlc" "$here/std_args.xl" -M "std=$stdDir" --import std -DfeatureDefaultAllocator=true -o "$bin" \
       2>"$work/a.err"; then
    bad "std_args" "build"; cat "$work/a.err"
  else
    # The arguments leave the shell as UTF-8 (Git Bash turns them into the UTF-16 command line).
    LC_ALL=C.UTF-8 "$bin" "a b" 'c"d' $'\xc3\xa9' 'x\y'; got=$?
    if [ "$got" = 0 ]; then ok "std_args"; else bad "std_args" "exit $got, want 0"; fi
  fi
fi

# --- 2m. macOS x86-64 under Rosetta ---------------------------------------------------------------------
# On an Intel Mac section 2 already runs the host target natively; on an arm64 Mac the x86-64 programs run
# under Rosetta (`arch -x86_64`).
if [ "$os" = macos ] && [ "$(uname -m)" = arm64 ]; then
  for row in "exit|42" "packs|0" "many_args|0" "atomics|0" "try_leave|0" "try_panic|0" "entry_args|0" \
      "asm_widths|0"; do
    IFS='|' read -r name code <<<"$row"
    bin="$work/x86-$name"
    if ! "$xlc" "$here/$name.xl" --target x86_64-apple-darwin -o "$bin" 2>"$work/m.err"; then
      bad "x86_64-macos/$name" "build"; cat "$work/m.err"; continue
    fi
    arch -x86_64 "$bin" >/dev/null 2>&1; got=$?
    if [ "$got" = "$code" ]; then ok "x86_64-macos/$name (Rosetta)"; else bad "x86_64-macos/$name" "exit $got, want $code"; fi
  done
  # c_abi with a clang peer: clang's x86-64 object has pc-relative relocations against sections
  # (SIGNED, SIGNED_4 to local data), which xlc's Mach-O linker reads.
  if ! cc -arch x86_64 -O2 -fPIC -fno-stack-protector -c "$here/c_abi.c" -o "$work/x86-c_abi_peer.o" 2>"$work/m.err"; then
    bad "x86_64-macos/c_abi" "C peer"; cat "$work/m.err"
  elif ! "$xlc" "$here/c_abi.xl" "$work/x86-c_abi_peer.o" --allow W0301 --target x86_64-apple-darwin \
       -o "$work/x86-c_abi" 2>"$work/m.err"; then
    bad "x86_64-macos/c_abi" "build"; cat "$work/m.err"
  else
    arch -x86_64 "$work/x86-c_abi"; got=$?
    if [ "$got" = 0 ]; then ok "x86_64-macos/c_abi (Rosetta)"; else bad "x86_64-macos/c_abi" "call $got came back wrong"; fi
  fi
fi

# --- 2l. macOS libSystem --------------------------------------------------------------------------------
# `@library("System")` links libSystem once: the build prints nothing (no "ignoring duplicate libraries").
if [ "$os" = macos ]; then
  if ! "$xlc" "$here/mac_system.xl" -o "$work/mac_system" >"$work/l.err" 2>&1; then
    bad "mac_system" "build"; cat "$work/l.err"
  elif [ -s "$work/l.err" ]; then
    bad "mac_system" "the build printed output"; cat "$work/l.err"
  else
    "$work/mac_system"; got=$?
    if [ "$got" = 0 ]; then ok "mac_system"; else bad "mac_system" "exit $got, want 0"; fi
  fi
  # `@library("z")`: xlc's own linker loads libz next to libSystem (mac_dylib.xl), for both CPUs (x86-64
  # under Rosetta on an arm64 Mac).
  for t in native x86_64-apple-darwin; do
    targ=; [ "$t" != native ] && targ="--target $t"
    # shellcheck disable=SC2086 # targ is empty or two words
    if ! "$xlc" "$here/mac_dylib.xl" $targ -o "$work/mac_dylib-$t" 2>"$work/l.err"; then
      bad "mac_dylib/$t" "build"; cat "$work/l.err"; continue
    fi
    "$work/mac_dylib-$t"; got=$?
    if [ "$got" = 0 ]; then ok "mac_dylib/$t"; else bad "mac_dylib/$t" "exit $got, want 0"; fi
  done
  # `--crt` with C++ (crt_cxx.cpp): xlc's own linker loads libc++, binds its names by flat lookup and
  # writes `__unwind_info`, so the exception is caught. Both CPUs.
  if command -v clang++ >/dev/null 2>&1; then
    for t in arm64 x86_64; do
      # An Intel Mac runs no arm64 code; an arm64 Mac runs x86-64 only under Rosetta.
      if ! arch "-$t" /usr/bin/true 2>/dev/null; then continue; fi
      if ! clang++ -arch "$t" -O1 -c "$here/crt_cxx.cpp" -o "$work/crt_cxx-$t.o" 2>"$work/l.err" ||
         ! "$xlc" "$here/crt_cxx.xl" "$work/crt_cxx-$t.o" --crt --allow W0301 --target "$t-apple-darwin" \
             -o "$work/crt_cxx-$t" 2>"$work/l.err"; then
        bad "crt_cxx/macos-$t" "build"; cat "$work/l.err"; continue
      fi
      arch "-$t" "$work/crt_cxx-$t"; got=$?
      if [ "$got" = 42 ]; then ok "crt_cxx/macos-$t"; else bad "crt_cxx/macos-$t" "exit $got, want 42"; fi
    done
  else
    echo "skip [e2e/crt_cxx macos] no clang++"
  fi
fi
# --- 2o. Linux --crt ------------------------------------------------------------------------------------
# `--crt` on a Linux host: xlc's own linker makes a dynamic program with the host's crt1.o, crti.o,
# crtbegin.o, libc.so (a linker script on glibc), libgcc, crtend.o and crtn.o. exit.xl exits 42 from
# `main`, called by the C library's `_start`; crt_cxx.xl adds C++ with libstdc++ (`-lstdc++`).
if [ "$os" = linux ]; then
  if ! "$xlc" "$here/exit.xl" --crt -o "$work/crt-exit" 2>"$work/l.err"; then
    bad "crt/linux" "build"; cat "$work/l.err"
  else
    "$work/crt-exit"; got=$?
    if [ "$got" = 42 ]; then ok "crt/linux"; else bad "crt/linux" "exit $got, want 42"; fi
  fi
  if command -v c++ >/dev/null 2>&1; then
    if ! c++ -O1 -c "$here/crt_cxx.cpp" -o "$work/crt_cxx.o" 2>"$work/l.err" ||
       ! "$xlc" "$here/crt_cxx.xl" "$work/crt_cxx.o" --crt --allow W0301 --link-arg -lstdc++ \
           -o "$work/crt_cxx" 2>"$work/l.err"; then
      bad "crt_cxx/linux" "build"; cat "$work/l.err"
    else
      "$work/crt_cxx"; got=$?
      if [ "$got" = 42 ]; then ok "crt_cxx/linux"; else bad "crt_cxx/linux" "exit $got, want 42"; fi
    fi
  else
    echo "skip [e2e/crt_cxx linux] no c++"
  fi
fi

# --- 2b. the C convention -------------------------------------------------------------------------------
# c_abi.xl and its C peer c_abi.c pass structs by value both ways; the peer is built by the host C
# compiler (clang-cl on Windows, `$CC` or `cc` elsewhere) without libc and linked into the program.
if [ "$os" = windows ]; then cc_cmd=clang-cl; else cc_cmd=${CC:-cc}; fi
if ! command -v "$cc_cmd" >/dev/null 2>&1; then
  echo "skip [e2e/c_abi] no C compiler ($cc_cmd)"
else
  if [ "$os" = windows ]; then
    # The peer is built for the CPU xlc builds for by default (its own), which on Windows on Arm,
    # with the x86-64 xlc under emulation, is not clang-cl's default.
    host_arch=$("$xlc" "$here/object.xl" --emit=obj -o "$work/host.o" 2>/dev/null &&
      llvm-readobj --file-headers "$work/host.o" 2>/dev/null | awk '/^Arch:/ { print $2 }')
    peer=c_abi_peer.obj
    (cd "$work" && clang-cl ${host_arch:+--target=$host_arch-pc-windows-msvc} -nologo -O2 -GS- -Zl -c -Fo"$peer" \
      -- "$here/c_abi.c") >"$work/c_abi.err" 2>&1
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
# The same on Linux arm64 (AAPCS64, 8-byte stack slots) and arm32 (AAPCS32 hard-float) from any host:
# clang cross-builds the peer, the program runs in a container.
if command -v clang >/dev/null 2>&1 && command -v docker >/dev/null 2>&1 &&
   docker info >/dev/null 2>&1; then
  for row in "aarch64-unknown-linux-gnu|aarch64-linux-gnu|linux/arm64|" \
      "armv7-unknown-linux-gnueabihf|armv7-linux-gnueabihf|linux/arm/v7|-mfloat-abi=hard -mfpu=vfpv3-d16 -marm" \
      "thumbv7-unknown-linux-gnueabihf|armv7-linux-gnueabihf|linux/arm/v7|-mfloat-abi=hard -mfpu=vfpv3-d16 -marm" \
      "x86_64-unknown-linux-gnu|x86_64-linux-gnu|linux/amd64|" \
      "i686-unknown-linux-gnu|i686-linux-gnu|linux/386|"; do
    IFS='|' read -r target triple platform cflags <<<"$row"
    dockerRuns "$platform" || continue
    mkdir -p "$work/cabi-$target"
    # shellcheck disable=SC2086
    if ! clang --target="$triple" $cflags -ffreestanding -fno-stack-protector -O2 -c "$here/c_abi.c" \
         -o "$work/cabi-$target/peer.o" 2>"$work/c_abi.err"; then
      bad "c_abi/$target" "C peer"; cat "$work/c_abi.err"
    elif ! "$xlc" "$here/c_abi.xl" "$work/cabi-$target/peer.o" --allow W0301 --target "$target" \
         -o "$work/cabi-$target/c_abi" 2>"$work/c_abi.err"; then
      bad "c_abi/$target" "build"; cat "$work/c_abi.err"
    else
      docker run --rm --platform "$platform" -v "$work/cabi-$target":/w busybox /w/c_abi; got=$?
      if [ "$got" = 0 ]; then ok "c_abi/$target"; else bad "c_abi/$target" "call $got came back wrong"; fi
    fi
  done
else
  echo "skip [e2e/c_abi linux] needs clang and docker"
fi

# --- 2c. the C header -----------------------------------------------------------------------------------
# The header of header_layout.xl must compile as C: every struct in it asserts its xlang size, so a
# `@packed` or `@align(N)` the header leaves out fails here.
if ! command -v "$cc_cmd" >/dev/null 2>&1; then
  echo "skip [e2e/header_layout] no C compiler ($cc_cmd)"
elif ! "$xlc" "$here/header_layout.xl" --emit=header -o "$work/header_layout.h" 2>"$work/h.err"; then
  bad "header_layout" "emit"; cat "$work/h.err"
else
  echo '#include "header_layout.h"' >"$work/header_layout.c"
  if [ "$os" = windows ]; then
    (cd "$work" && clang-cl -nologo -Zs -TC header_layout.c) >"$work/h.err" 2>&1
  else
    (cd "$work" && "$cc_cmd" -std=c11 -fsyntax-only header_layout.c) >"$work/h.err" 2>&1
  fi
  if [ $? = 0 ]; then ok "header_layout"; else bad "header_layout" "the C compiler rejects it"; cat "$work/h.err"; fi
fi

# --- 3. every target ------------------------------------------------------------------------------------
for target in aarch64-apple-darwin aarch64-unknown-linux-gnu aarch64-unknown armv7-unknown-linux-gnueabihf armv7-unknown \
    thumbv7-unknown-linux-gnueabihf aarch64-pc-windows-msvc aarch64-windows \
    x86_64-apple-darwin x86_64-unknown-linux-gnu x86_64-unknown x86_64-pc-windows-msvc \
    i686-unknown-linux-gnu i686-unknown i686-pc-windows-msvc; do
  if "$xlc" "$here/object.xl" --emit=obj --target "$target" -o "$work/t-$target.o" 2>"$work/t.err" && [ -s "$work/t-$target.o" ]; then
    # A malformed object fails here: llvm-readobj (any format) must read its symbols without an error,
    # and on macOS the system nm a Mach-O one (the GNU nm of Linux and Windows reads no Mach-O).
    if command -v llvm-readobj >/dev/null 2>&1 && ! llvm-readobj --symbols "$work/t-$target.o" >"$work/t.err" 2>&1; then
      bad "object-$target" "malformed object"; tail -3 "$work/t.err"
    elif [ "$os" = macos ] && [[ "$target" == *-apple-darwin ]] && ! nm "$work/t-$target.o" >"$work/t.err" 2>&1; then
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
# The x86 COFF objects read back with their machine and the data relocation of answer (AMD64 ADDR64,
# I386 DIR32); the i386 symbols carry the cdecl `_` prefix.
if command -v llvm-readobj >/dev/null 2>&1; then
  if llvm-readobj --file-headers -r "$work/t-x86_64-pc-windows-msvc.o" 2>&1 | grep -q "IMAGE_FILE_MACHINE_AMD64" &&
     llvm-readobj -r "$work/t-x86_64-pc-windows-msvc.o" 2>&1 | grep -q "IMAGE_REL_AMD64_ADDR64 answer" &&
     llvm-readobj --file-headers "$work/t-i686-pc-windows-msvc.o" 2>&1 | grep -q "IMAGE_FILE_MACHINE_I386" &&
     llvm-readobj -r "$work/t-i686-pc-windows-msvc.o" 2>&1 | grep -q "IMAGE_REL_I386_DIR32 _answer"; then
    ok "coff-readobj/x86"
  else
    bad "coff-readobj/x86" "the x86 COFF objects lack the machine, the ADDR64/DIR32 relocation of answer, or the _ prefix"
  fi
fi

# --- 3c. Windows arm64 from any host --------------------------------------------------------------------
# `lld-link` links the programs without the CRT (`mainCRTStartup`, kernel32 `ExitProcess` through an import
# library made by `llvm-dlltool`). The image must be an ARM64 PE that imports ExitProcess. Running it needs
# Windows on Arm (the windows-11-arm runner of CI): there the programs run with their exit codes; elsewhere
# that part is skipped.
if ! command -v lld-link >/dev/null 2>&1 || ! command -v llvm-dlltool >/dev/null 2>&1; then
  echo "skip [e2e/windows-arm64] no lld-link or llvm-dlltool"
else
  for row in "exit|42" "packs|0" "many_args|0" "try_leave|0" "try_panic|0" "entry_args|0" "win_api|0"; do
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
    # The functions have .pdata/.xdata unwind records that llvm-readobj decodes without a complaint.
    if command -v llvm-readobj >/dev/null 2>&1; then
      llvm-readobj --unwind "$bin" >"$work/w.uw" 2>&1
      if ! grep -q "RuntimeFunction" "$work/w.uw" || grep -qi "warning\|error" "$work/w.uw"; then
        bad "aarch64-windows/$name" "no readable unwind data"; grep -i "warning\|error" "$work/w.uw" | head -3; continue
      fi
    fi
    if [ "$win_arm" = yes ]; then
      "$bin"; got=$?
      if [ "$got" = "$code" ]; then ok "aarch64-windows/$name"; else bad "aarch64-windows/$name" "exit $got, want $code"; fi
    else
      ok "aarch64-windows/$name (linked; run skipped: needs Windows on Arm)"
    fi
  done
  if [ "$win_arm" = yes ] && command -v clang-cl >/dev/null 2>&1; then winCabi aarch64-pc-windows-msvc; fi
fi

# --- 3c-x86. Windows x64 and i686 ----------------------------------------------------------------------
# The same programs as 3c for the x86-64 and i386 PE targets: the image must have the right machine and import
# ExitProcess. On Windows the programs run (i686 through WOW64 on a 64-bit Windows); elsewhere they are only linked.
if ! command -v lld-link >/dev/null 2>&1 || ! command -v llvm-dlltool >/dev/null 2>&1; then
  echo "skip [e2e/windows-x86] no lld-link or llvm-dlltool"
else
  for row in "x86_64-pc-windows-msvc|AMD64" "i686-pc-windows-msvc|I386"; do
    IFS='|' read -r target machine <<<"$row"
    for row2 in "exit|42" "packs|0" "many_args|0" "try_leave|0" "try_panic|0" "entry_args|0" "win_api|0" \
        "asm_widths|0"; do
      IFS='|' read -r name code <<<"$row2"
      bin="$work/win-$target-$name.exe"
      if ! "$xlc" "$here/$name.xl" --target "$target" -o "$bin" 2>"$work/w.err"; then
        bad "$target/$name" "build"; cat "$work/w.err"; continue
      fi
      if command -v llvm-readobj >/dev/null 2>&1 &&
         ! { llvm-readobj --file-headers "$bin" | grep -q "IMAGE_FILE_MACHINE_$machine" &&
             llvm-readobj --coff-imports "$bin" | grep -q "ExitProcess"; }; then
        bad "$target/$name" "not a $machine PE importing ExitProcess"; continue
      fi
      if [ "$os" = windows ]; then
        "$bin"; got=$?
        if [ "$got" = "$code" ]; then ok "$target/$name"; else bad "$target/$name" "exit $got, want $code"; fi
      else
        ok "$target/$name (linked; run skipped: needs Windows)"
      fi
    done
  done
  # The host's own C convention is section 2b; i686 runs through WOW64.
  if [ "$os" = windows ] && command -v clang-cl >/dev/null 2>&1; then winCabi i686-pc-windows-msvc; fi
  # Two objects of xlc in one link: each defines the same weak names, and their defaults must not
  # collide. The x86 programs run on Windows, the arm64 one on Windows on Arm.
  for target in x86_64-pc-windows-msvc i686-pc-windows-msvc aarch64-pc-windows-msvc; do
    obj="$work/two-$target.obj"; bin="$work/two-$target.exe"
    if ! "$xlc" "$here/two_objects_lib.xl" --emit=obj --target "$target" -o "$obj" 2>"$work/w.err" ||
       ! "$xlc" "$here/two_objects.xl" "$obj" --allow W0301 --target "$target" -o "$bin" 2>"$work/w.err"; then
      bad "$target/two_objects" "build"; cat "$work/w.err"; continue
    fi
    runs=no
    case "$target" in aarch64-*) [ "$win_arm" = yes ] && runs=yes ;; *) [ "$os" = windows ] && runs=yes ;; esac
    if [ "$runs" = yes ]; then
      "$bin"; got=$?
      if [ "$got" = 0 ]; then ok "$target/two_objects"; else bad "$target/two_objects" "exit $got, want 0"; fi
    else
      ok "$target/two_objects (linked; run skipped: needs Windows)"
    fi
  done
  # Two library objects of xlc, neither with an `@entry`, in a program and in a DLL: both define
  # the weak `_xl_initAll`, `_xl_finiAll` and `_DllMainCRTStartup`, and the `@init` hooks of every
  # object must run (two_libs.xl, two_libs_host.xl). The DLL exports the `export(c)` functions of
  # the added object too (`/EXPORT` directives of its object), checked on every host.
  # The arm64 DLL is also checked on every host: its entry is the COMDAT thunk of the weak
  # `_DllMainCRTStartup` (coff/index.xl), one `b` that must reach the body, whose third
  # instruction compares the reason with 1. lld-link ORs a BRANCH26 distance into the field, and
  # a thunk that carried the offset there jumped into the middle of a hook walker.
  armDllEntryOk() {
    local hdr ep base at target
    hdr=$(llvm-readobj --file-headers "$1")
    ep=$(awk '/AddressOfEntryPoint:/ { print $2 }' <<<"$hdr")
    base=$(awk '/ImageBase:/ { print $2 }' <<<"$hdr")
    at=$((base + ep))
    target=$(llvm-objdump -d --start-address=$at --stop-address=$((at + 4)) "$1" |
      sed -n 's/.*[[:space:]]b[[:space:]]*0x\([0-9a-f]*\).*/\1/p' | head -1)
    [ -n "$target" ] || return 1
    at=$((16#$target))
    llvm-objdump -d --start-address=$at --stop-address=$((at + 16)) "$1" | grep -q "cmp[[:space:]]*x1, #0x1"
  }
  for target in x86_64-pc-windows-msvc i686-pc-windows-msvc aarch64-pc-windows-msvc; do
    dir="$work/two-libs-$target"; mkdir -p "$dir"
    if ! "$xlc" "$here/two_libs_a.xl" --emit=obj --allow W0301 --target "$target" -o "$dir/a.obj" 2>"$work/w.err" ||
       ! "$xlc" "$here/two_libs_b.xl" --emit=obj --target "$target" -o "$dir/b.obj" 2>"$work/w.err" ||
       ! "$xlc" "$here/two_libs.xl" "$dir/a.obj" "$dir/b.obj" --allow W0301 --target "$target" \
           -o "$dir/two_libs.exe" 2>"$work/w.err" ||
       ! "$xlc" "$here/two_libs_a.xl" "$dir/b.obj" --emit=shared --allow W0301 --target "$target" \
           -o "$dir/two_libs.dll" 2>"$work/w.err" ||
       ! "$xlc" "$here/two_libs_host.xl" --target "$target" -o "$dir/host.exe" 2>"$work/w.err"; then
      bad "$target/two_libs" "build"; cat "$work/w.err"; continue
    fi
    if command -v llvm-readobj >/dev/null 2>&1 && ! llvm-readobj --coff-exports "$dir/two_libs.dll" | grep -q "Name: twoLibsB$"; then
      bad "$target/two_libs" "the DLL does not export twoLibsB of the added object"; continue
    fi
    if [ "$target" = aarch64-pc-windows-msvc ] && command -v llvm-readobj >/dev/null 2>&1 &&
       command -v llvm-objdump >/dev/null 2>&1 && ! armDllEntryOk "$dir/two_libs.dll"; then
      bad "$target/two_libs" "the DLL entry does not reach _DllMainCRTStartup"; continue
    fi
    runs=no
    case "$target" in aarch64-*) [ "$win_arm" = yes ] && runs=yes ;; *) [ "$os" = windows ] && runs=yes ;; esac
    if [ "$runs" = yes ]; then
      "$dir/two_libs.exe"; got=$?
      "$dir/host.exe"; got2=$?
      if [ "$got" = 0 ] && [ "$got2" = 0 ]; then ok "$target/two_libs"
      else bad "$target/two_libs" "exit $got (program), $got2 (DLL host), want 0 and 0"; fi
    else
      ok "$target/two_libs (linked; run skipped: needs Windows)"
    fi
  done
  # Imported data: win_data.xl reads `winDataAnswer`, a global the DLL win_data_lib.xl exports
  # (`/EXPORT:winDataAnswer,DATA`). The program's object must reach it through the import address
  # slot `__imp_winDataAnswer` (`__imp__winDataAnswer` on i386), the image must import it from the
  # DLL, and the program exits 42 where it runs. A declared global was defined in the program's own
  # object, and the DLL exported no data. No relocation may name `winDataAnswer` itself: a global
  # initializer holding its address was a plain ADDR64/DIR32 against it, which our linker resolved
  # to the import's code thunk.
  for target in x86_64-pc-windows-msvc i686-pc-windows-msvc aarch64-pc-windows-msvc; do
    dir="$work/win-data-$target"; mkdir -p "$dir"
    if ! "$xlc" "$here/win_data_lib.xl" --emit=shared --target "$target" -o "$dir/win_data_lib.dll" 2>"$work/w.err" ||
       ! "$xlc" "$here/win_data.xl" --emit=obj --allow W0301 --target "$target" -o "$dir/win_data.obj" 2>"$work/w.err" ||
       ! "$xlc" "$here/win_data.xl" "$dir/win_data_lib.lib" --allow W0301 --target "$target" \
           -o "$dir/win_data.exe" 2>"$work/w.err"; then
      bad "$target/win_data" "build"; cat "$work/w.err"; continue
    fi
    if command -v llvm-readobj >/dev/null 2>&1; then
      if ! llvm-readobj -r "$dir/win_data.obj" | grep -Eq "__imp__?winDataAnswer"; then
        bad "$target/win_data" "the object does not load winDataAnswer through __imp_"; continue
      fi
      if llvm-readobj -r "$dir/win_data.obj" | grep -Eq " _?winDataAnswer \("; then
        bad "$target/win_data" "the object relocates against winDataAnswer, not __imp_"; continue
      fi
      if ! llvm-readobj --coff-exports "$dir/win_data_lib.dll" | grep -q "Name: winDataAnswer$" ||
         ! llvm-readobj --coff-imports "$dir/win_data.exe" | grep -q "Symbol: winDataAnswer "; then
        bad "$target/win_data" "the DLL does not export winDataAnswer or the program does not import it"; continue
      fi
    fi
    runs=no
    case "$target" in aarch64-*) [ "$win_arm" = yes ] && runs=yes ;; *) [ "$os" = windows ] && runs=yes ;; esac
    if [ "$runs" = yes ]; then
      (cd "$dir" && ./win_data.exe); got=$?
      if [ "$got" = 42 ]; then ok "$target/win_data"; else bad "$target/win_data" "exit $got, want 42"; fi
    else
      ok "$target/win_data (linked; run skipped: needs Windows)"
    fi
  done
  # --crt: the static MSVC C runtime. Its libraries come from, first found:
  # - XLC_WIN_CRT, the root of an xwin splat (crt/lib/<arch>, sdk/lib/ucrt/<arch>, sdk/lib/um/<arch>);
  # - on Windows, the Visual Studio that vswhere finds and the newest Windows 10 SDK (the CI runners
  #   have both; their shells set no LIB);
  # - for x64 only, LIB (a Visual Studio developer prompt).
  # xlc's own PE linker links them. The image's entry is the CRT's mainCRTStartup (libcmt), which calls
  # the object's C `main`; the object defines no mainCRTStartup of its own then (i386 adds `_` to both).
  # exit.xl exits 42 through
  # the CRT's `exit` where it runs: x64 and i686 on any Windows, arm64 on Windows on Arm.
  vsLib=; sdkLib=
  if [ "$os" = windows ]; then
    pf86=$(cygpath -u "C:/Program Files (x86)")
    vswhere="$pf86/Microsoft Visual Studio/Installer/vswhere.exe"
    if [ -x "$vswhere" ]; then
      vs=$("$vswhere" -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 \
           -property installationPath 2>/dev/null | tr -d '\r')
      if [ -n "$vs" ]; then
        vs=$(cygpath -u "$vs")
        ver=$(tr -d '\r\n ' <"$vs/VC/Auxiliary/Build/Microsoft.VCToolsVersion.default.txt" 2>/dev/null)
        [ -n "$ver" ] && [ -d "$vs/VC/Tools/MSVC/$ver/lib" ] && vsLib="$vs/VC/Tools/MSVC/$ver/lib"
      fi
    fi
    kits="$pf86/Windows Kits/10/Lib"
    for d in $(ls -1 "$kits" 2>/dev/null | grep '^10\.' | sort -t. -k3,3n -k4,4n -r); do
      [ -d "$kits/$d/ucrt" ] && { sdkLib="$kits/$d"; break; }
    done
  fi
  # When the CRT program fails: its headers and the fault under cdb (the Windows SDK debugger),
  # then the same object linked by lld-link, where there is one, for comparison.
  crt_diag() {
    command -v llvm-readobj >/dev/null 2>&1 &&
      llvm-readobj --file-headers --sections --coff-tls-directory --coff-load-config "$bin" | head -400
    local dbg=x64; [ "$dir" = x86 ] && dbg=x86
    local cdb="$pf86/Windows Kits/10/Debuggers/$dbg/cdb.exe"
    if [ -x "$cdb" ]; then
      # At the initial break (after the loader) the image's page protections, then every later
      # protection change with its caller, then at the fault the protections again.
      "$cdb" -G -c "sxe -c \".exr -1; r; u @\$scopeip-0x20 L20; kn 30; !address -f:Image; q\" av; bp ntdll!NtProtectVirtualMemory \"kn 8; gc\"; !address -f:Image; g" \
        "$(cygpath -w "$bin")" 2>&1 | grep -vE 'natvis|Gallery|[Rr]epositor' | tail -250
    else
      echo "(no cdb at $cdb)"
    fi
    if command -v lld-link >/dev/null 2>&1 &&
       LIB="$crtlib" "$xlc" "$here/exit.xl" --crt --target "$target" --emit=obj -o "$work/crt-$target.obj"; then
      local m=x64; [ "$dir" = x86 ] && m=x86
      MSYS2_ARG_CONV_EXCL='*' LIB="$crtlib" lld-link -nologo -machine:$m -subsystem:console -out:"$(cygpath -w "$work/ref-$target.exe")" \
        "$(cygpath -w "$work/crt-$target.obj")" libcmt.lib && {
        "$work/ref-$target.exe"; echo "lld-link image exit $?"
        llvm-readobj --file-headers --sections --coff-tls-directory --coff-load-config "$work/ref-$target.exe" | head -400
      }
    fi
  }
  for row in "x86_64-pc-windows-msvc|x86_64|x64" "aarch64-pc-windows-msvc|aarch64|arm64" \
      "i686-pc-windows-msvc|x86|x86"; do
    IFS='|' read -r target dir msdir <<<"$row"
    crtlib=
    if [ -n "${XLC_WIN_CRT:-}" ]; then
      crtlib="$XLC_WIN_CRT/crt/lib/$dir;$XLC_WIN_CRT/sdk/lib/ucrt/$dir;$XLC_WIN_CRT/sdk/lib/um/$dir"
    elif [ -n "$vsLib" ] && [ -n "$sdkLib" ] && [ -f "$vsLib/$msdir/libcmt.lib" ] &&
         [ -f "$sdkLib/ucrt/$msdir/libucrt.lib" ] && [ -f "$sdkLib/um/$msdir/kernel32.lib" ]; then
      crtlib="$(cygpath -w "$vsLib/$msdir");$(cygpath -w "$sdkLib/ucrt/$msdir");$(cygpath -w "$sdkLib/um/$msdir")"
    elif [ "$dir" = x86_64 ]; then
      crtlib=${LIB:-}
    fi
    if [ -z "$crtlib" ]; then echo "skip [e2e/$target/crt] no XLC_WIN_CRT, Visual Studio $msdir libraries or LIB"; continue; fi
    bin="$work/crt-$target.exe"
    if ! LIB="$crtlib" "$xlc" "$here/exit.xl" --crt --target "$target" -o "$bin" 2>"$work/w.err"; then
      bad "$target/crt" "build"; cat "$work/w.err"; continue
    fi
    # The object has no mainCRTStartup under --crt, so a link that succeeds took libcmt's. Without the
    # CRT the image imports only ExitProcess; the CRT imports much more of kernel32.
    if command -v llvm-readobj >/dev/null 2>&1 &&
       [ "$(llvm-readobj --coff-imports "$bin" | grep -c 'Symbol:')" -lt 10 ]; then
      bad "$target/crt" "the image does not import what the C runtime needs"
      llvm-readobj --coff-imports "$bin" | head -20; continue
    fi
    runs=no
    case "$target" in aarch64-*) [ "$win_arm" = yes ] && runs=yes ;; *) [ "$os" = windows ] && runs=yes ;; esac
    if [ "$runs" = yes ]; then
      "$bin"; got=$?
      if [ "$got" = 42 ]; then ok "$target/crt"; else bad "$target/crt" "exit $got, want 42"; crt_diag; fi
    else
      need=Windows; case "$target" in aarch64-*) need="Windows on Arm" ;; esac
      ok "$target/crt (linked; run skipped: needs $need)"
    fi
  done
fi

# --- 3e. Windows `syscall` arguments 5 to 8 -------------------------------------------------------------
# win_syscall_args.xl makes NT system calls of six and eight arguments whose results show where the kernel
# found each one; the numbers are `const`s, which the Windows selectors need folded. Linked from any host;
# run on Windows x64 (not under the x64 emulation of Windows on Arm) and on Windows on Arm for arm64.
for row in "x86_64-pc-windows-msvc|AMD64" "aarch64-pc-windows-msvc|ARM64"; do
  IFS='|' read -r target machine <<<"$row"
  bin="$work/wsa-$target.exe"
  if ! "$xlc" "$here/win_syscall_args.xl" --target "$target" -o "$bin" 2>"$work/w.err"; then
    bad "$target/win_syscall_args" "build"; cat "$work/w.err"; continue
  fi
  if command -v llvm-readobj >/dev/null 2>&1 &&
     ! llvm-readobj --file-headers "$bin" | grep -q "IMAGE_FILE_MACHINE_$machine"; then
    bad "$target/win_syscall_args" "not a $machine PE"; continue
  fi
  runs=no
  case "$target" in
    aarch64-*) [ "$win_arm" = yes ] && runs=yes ;;
    *) [ "$os" = windows ] && [ "$win_arm" = no ] && runs=yes ;;
  esac
  if [ "$runs" = yes ]; then
    "$bin"; got=$?
    if [ "$got" = 0 ]; then ok "$target/win_syscall_args"; else bad "$target/win_syscall_args" "exit $got, want 0"; fi
  else
    ok "$target/win_syscall_args (linked; run skipped: needs $([ "$machine" = ARM64 ] && echo "Windows on Arm" || echo "x64 Windows"))"
  fi
done

# --- 3d. shared libraries -------------------------------------------------------------------------------
# `--emit=shared` of shared_init.xl: the loader runs its `@init` hook, so the host shared_init.c exits 7. On
# macOS and Linux the host OS runs it, and its exit runs the `@fini` hook too; Linux arm64 and arm32 also run
# from any host in a glibc container (the host is built without a C library and leaves through exit_group, so
# only `@init` is checked there; the container's loader maps the library); Windows arm64 is checked statically:
# a DLL with an entry that exports `libReady` and holds `svc #0xf` for the constant `syscall` number.
si_src="$here/shared_init.xl"
case "$os" in
  macos | linux)
    lib="$work/libsi.dylib"; [ "$os" = linux ] && lib="$work/libsi.so"
    if ! "$xlc" "$si_src" --emit=shared -o "$lib" 2>"$work/s.err"; then
      bad "shared/$os" "build"; cat "$work/s.err"
    elif ! "${CC:-cc}" -o "$work/si-host" "$here/shared_init.c" -L"$work" -lsi -Wl,-rpath,"$work" 2>"$work/s.err"; then
      bad "shared/$os" "the C host does not link"; cat "$work/s.err"
    else
      # The C library's exit runs the library's `@fini` hook (DT_FINI; on macOS the hook registered
      # with __cxa_atexit at load), which writes "xlc e2e fini".
      out=$("$work/si-host"); got=$?
      if [ "$got" != 7 ]; then bad "shared/$os" "exit $got, want 7 (the @init hook did not run)"
      elif ! grep -qF "xlc e2e fini" <<<"$out"; then bad "shared/$os" "the @fini hook did not run"
      else ok "shared/$os"; fi
    fi ;;
esac
# macOS: dylib_hooks.xl as a dylib inserted into an xlang program (write.xl, which has its own strong
# `_xl_initAll`) must run its own `@init` hook first and its own `@fini` hook at exit. Checked for the host
# CPU and, on an arm64 Mac, for x86-64 under Rosetta (an x86-64 program runs there when started directly;
# `arch` is a system binary and dyld would drop DYLD_INSERT_LIBRARIES for it).
if [ "$os" = macos ]; then
  dh_targets=native; [ "$(uname -m)" = arm64 ] && dh_targets="native x86_64-apple-darwin"
  for t in $dh_targets; do
    targ=; [ "$t" != native ] && targ="--target $t"
    # shellcheck disable=SC2086 # targ is empty or two words
    if ! "$xlc" "$here/dylib_hooks.xl" --emit=shared $targ -o "$work/libdh-$t.dylib" 2>"$work/dh.err" ||
       ! "$xlc" "$here/write.xl" $targ -o "$work/dh-host-$t" 2>>"$work/dh.err"; then
      bad "dylib_hooks/$t" "build"; cat "$work/dh.err"; continue
    fi
    out=$(DYLD_INSERT_LIBRARIES="$work/libdh-$t.dylib" "$work/dh-host-$t" 2>&1); got=$?
    if [ "$got" != 0 ]; then bad "dylib_hooks/$t" "exit $got, want 0"; echo "$out"
    elif [ "$(head -1 <<<"$out")" != "xlc e2e dylib init" ]; then
      bad "dylib_hooks/$t" "the dylib's @init hook did not run first"; echo "$out"
    elif ! grep -qF "xlc e2e write" <<<"$out" || ! grep -qF "xlc e2e dylib fini" <<<"$out"; then
      bad "dylib_hooks/$t" "the host or the dylib's @fini hook did not run"; echo "$out"
    else ok "dylib_hooks/$t"; fi
  done
  # Two library objects of xlc, neither with an `@entry`, in a program and in a dylib (two_libs.xl,
  # two_libs_host.xl): the `@init` hooks of every object must run, not only those of the object whose
  # `_xl_initAll` ld64 kept, and the dylib exports the functions of the added object.
  for t in $dh_targets; do
    targ=; [ "$t" != native ] && targ="--target $t"
    dir="$work/two-libs-$t"; mkdir -p "$dir"
    # shellcheck disable=SC2086 # targ is empty or two words
    if ! "$xlc" "$here/two_libs_a.xl" --emit=obj --allow W0301 $targ -o "$dir/a.o" 2>"$work/tl.err" ||
       ! "$xlc" "$here/two_libs_b.xl" --emit=obj $targ -o "$dir/b.o" 2>"$work/tl.err" ||
       ! "$xlc" "$here/two_libs.xl" "$dir/a.o" "$dir/b.o" --allow W0301 $targ -o "$dir/two_libs" 2>"$work/tl.err" ||
       ! "$xlc" "$here/two_libs_a.xl" "$dir/b.o" --emit=shared --allow W0301 $targ -o "$dir/libtwo_libs.dylib" \
           2>"$work/tl.err" ||
       ! "$xlc" "$here/two_libs_host.xl" $targ --link-arg -L"$dir" --link-arg -Wl,-rpath,"$dir" -o "$dir/host" \
           2>"$work/tl.err"; then
      bad "two_libs/$t" "build"; cat "$work/tl.err"; continue
    fi
    "$dir/two_libs"; got=$?
    "$dir/host"; got2=$?
    if [ "$got" = 0 ] && [ "$got2" = 0 ]; then ok "two_libs/$t"
    else bad "two_libs/$t" "exit $got (program), $got2 (dylib host), want 0 and 0"; fi
  done
fi
if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1 && command -v ld.lld >/dev/null 2>&1 &&
   command -v clang >/dev/null 2>&1; then
  # arm32: the library is position independent (pc-relative `movw`/`movt`) and marked hard-float
  # (.ARM.attributes), or the armhf loader skips it.
  for row in "aarch64-unknown-linux-gnu|aarch64-linux-gnu|linux/arm64|/lib/ld-linux-aarch64.so.1|" \
      "armv7-unknown-linux-gnueabihf|armv7-linux-gnueabihf|linux/arm/v7|/lib/ld-linux-armhf.so.3|-mfloat-abi=hard -marm" \
      "thumbv7-unknown-linux-gnueabihf|armv7-linux-gnueabihf|linux/arm/v7|/lib/ld-linux-armhf.so.3|-mfloat-abi=hard -marm" \
      "x86_64-unknown-linux-gnu|x86_64-linux-gnu|linux/amd64|/lib64/ld-linux-x86-64.so.2|" \
      "i686-unknown-linux-gnu|i686-linux-gnu|linux/386|/lib/ld-linux.so.2|"; do
    IFS='|' read -r target triple platform loader cflags <<<"$row"
    dockerRuns "$platform" || continue
    so="$work/so-$target"
    mkdir -p "$so"
    if ! "$xlc" "$si_src" --emit=shared --target "$target" -o "$so/libsi.so" 2>"$work/s.err"; then
      bad "shared/$target" "build"; cat "$work/s.err"; continue
    fi
    # The library's SONAME (libsi.so) is what the host needs, so /w/libsi.so is found through the rpath.
    # shellcheck disable=SC2086
    if ! { clang --target="$triple" $cflags -DXL_NOLIBC -fPIE -O1 -c "$here/shared_init.c" -o "$so/host.o" &&
           ld.lld -pie -dynamic-linker "$loader" -rpath /w -o "$so/host" "$so/host.o" "$so/libsi.so"; } 2>"$work/s.err"; then
      bad "shared/$target" "the host does not link"; cat "$work/s.err"; continue
    fi
    # The host needs the platform's loader. busybox:glibc ships only the 32-bit loader for amd64, so the
    # x86-64 row uses debian:bookworm-slim (it has /lib64/ld-linux-x86-64.so.2). The busybox:glibc tag
    # holds one platform at a time: pull the right one when it holds another.
    image=busybox:glibc
    [ "$target" = x86_64-unknown-linux-gnu ] && image=debian:bookworm-slim
    want=${platform#linux/}; want=${want%%/*}
    if [ "$(docker image inspect -f '{{.Architecture}}' "$image" 2>/dev/null)" != "$want" ]; then
      docker pull -q --platform "$platform" "$image" >/dev/null 2>&1
    fi
    docker run --rm --platform "$platform" -v "$so":/w "$image" /w/host; got=$?
    if [ "$got" = 7 ]; then ok "shared/$target"; else bad "shared/$target" "exit $got, want 7"; fi
    # two_libs_host.xl loads libtwo_libs.so, made of two_libs_a.xl and the object of two_libs_b.xl: the
    # loader must run the `@init` hooks of both objects (DT_INIT walks the library's own hook table), and
    # the library exports the functions of the added object. The xlang host is linked dynamic and
    # without a C library: its own `_start`, the platform's loader, non-PIE (the i686 code keeps no GOT
    # pointer in ebx for a PIC PLT).
    tl="$work/tl-$target"; mkdir -p "$tl"
    emu=; case "$target" in armv7* | thumbv7*) emu="-m armelf_linux_eabi" ;; i686*) emu="-m elf_i386" ;; x86_64*) emu="-m elf_x86_64" ;; esac
    # shellcheck disable=SC2086 # emu is empty or two words
    if ! "$xlc" "$here/two_libs_b.xl" --emit=obj --target "$target" -o "$tl/b.o" 2>"$work/s.err" ||
       ! "$xlc" "$here/two_libs_a.xl" "$tl/b.o" --emit=shared --allow W0301 --target "$target" -o "$tl/libtwo_libs.so" \
           2>"$work/s.err" ||
       ! "$xlc" "$here/two_libs_host.xl" --emit=obj --target "$target" -o "$tl/host.o" 2>"$work/s.err" ||
       ! ld.lld $emu -dynamic-linker "$loader" -rpath /w -o "$tl/host" "$tl/host.o" "$tl/libtwo_libs.so" 2>"$work/s.err"; then
      bad "two_libs-shared/$target" "build"; cat "$work/s.err"; continue
    fi
    docker run --rm --platform "$platform" -v "$tl":/w "$image" /w/host; got=$?
    if [ "$got" = 0 ]; then ok "two_libs-shared/$target"; else bad "two_libs-shared/$target" "exit $got, want 0"; fi
    # got_lib.xl: libgot.so takes the address of `twoLibsB` of libtwo_libs.so, so it must load it from
    # its GOT slot (pc-relative, ld.lld refuses the library); got_host.xl calls it through the address.
    # i686 has no GOT access: call_lib.xl only calls it, through the stub of xlc's own linker.
    gl="$here/got_lib.xl"; case "$target" in i686*) gl="$here/call_lib.xl" ;; esac
    # shellcheck disable=SC2086 # emu is empty or two words
    if ! "$xlc" "$gl" --emit=shared --target "$target" --link-arg -L"$tl" -o "$tl/libgot.so" 2>"$work/s.err" ||
       ! "$xlc" "$here/got_host.xl" --emit=obj --target "$target" -o "$tl/got_host.o" 2>"$work/s.err" ||
       ! ld.lld $emu -dynamic-linker "$loader" -rpath /w -o "$tl/got_host" "$tl/got_host.o" "$tl/libgot.so" \
           "$tl/libtwo_libs.so" 2>"$work/s.err"; then
      bad "got-shared/$target" "build"; cat "$work/s.err"; continue
    fi
    docker run --rm --platform "$platform" -v "$tl":/w "$image" /w/got_host; got=$?
    if [ "$got" = 0 ]; then ok "got-shared/$target"; else bad "got-shared/$target" "exit $got, want 0"; fi
  done
else
  echo "skip [e2e/shared/linux] needs docker, clang and ld.lld"
fi
if command -v lld-link >/dev/null 2>&1 && command -v llvm-dlltool >/dev/null 2>&1 && command -v llvm-readobj >/dev/null 2>&1 &&
   command -v llvm-objdump >/dev/null 2>&1; then
  dll="$work/si.dll"
  if ! "$xlc" "$si_src" --emit=shared --target aarch64-pc-windows-msvc -o "$dll" 2>"$work/s.err"; then
    bad "shared/aarch64-windows" "build"; cat "$work/s.err"
  elif ! llvm-readobj --coff-exports "$dll" | grep -q "Name: libReady"; then
    bad "shared/aarch64-windows" "the DLL does not export libReady"
  elif llvm-readobj --file-headers "$dll" | grep -q "AddressOfEntryPoint: 0x0$"; then
    bad "shared/aarch64-windows" "the DLL has no entry"
  elif ! llvm-objdump -d "$dll" | grep -q "svc.*#0xf"; then
    bad "shared/aarch64-windows" "no svc #0xf for syscall(0xf, ...)"
  else
    ok "shared/aarch64-windows (linked; run skipped: needs Windows on Arm)"
  fi
else
  echo "skip [e2e/shared/aarch64-windows] needs lld-link, llvm-dlltool, llvm-readobj and llvm-objdump"
fi
# The x86 PE DLLs: x86-64 keeps `libRawClose` (its NT syscall stub holds `syscall`); i686 has no
# `syscall` (E0714, WOW64 has no direct interface), so shared_init.xl leaves `libRawClose` out there.
# The x86-64 DLL entry is called by the loader under Win64, where rdi and rsi are callee-saved; the
# hooks it calls use them as xlang argument registers, so it must save both before its first call.
entryHead() {
  local hdr ep base at first
  hdr=$(llvm-readobj --file-headers "$1")
  ep=$(awk '/AddressOfEntryPoint:/ { print $2 }' <<<"$hdr")
  base=$(awk '/ImageBase:/ { print $2 }' <<<"$hdr")
  at=$((base + ep))
  # The entry is weak: its address is the COMDAT thunk (coff/index.xl), one `jmp` to the body.
  first=$(llvm-objdump -d --x86-asm-syntax=intel --start-address=$at --stop-address=$((at + 16)) "$1" |
    awk '/^ *[0-9a-f]+:/ { print; exit }')
  if [[ "$first" =~ jmp[[:space:]]+0x([0-9a-f]+) ]]; then at=$((16#${BASH_REMATCH[1]})); fi
  llvm-objdump -d --x86-asm-syntax=intel --start-address=$at --stop-address=$((at + 64)) "$1" |
    awk '/^ *[0-9a-f]+:/ { print } /\tcall\t/ { exit }'
}
if command -v lld-link >/dev/null 2>&1 && command -v llvm-readobj >/dev/null 2>&1 &&
   command -v llvm-objdump >/dev/null 2>&1; then
  for target in x86_64-pc-windows-msvc i686-pc-windows-msvc; do
    dll="$work/si-$target.dll"
    if ! "$xlc" "$si_src" --emit=shared --target "$target" -o "$dll" 2>"$work/s.err"; then
      bad "shared/$target" "build"; cat "$work/s.err"
    elif ! llvm-readobj --coff-exports "$dll" | grep -q "Name: libReady"; then
      bad "shared/$target" "the DLL does not export libReady"
    elif llvm-readobj --file-headers "$dll" | grep -q "AddressOfEntryPoint: 0x0$"; then
      bad "shared/$target" "the DLL has no entry"
    elif [ "$target" = x86_64-pc-windows-msvc ] && ! llvm-objdump -d "$dll" | grep -q "syscall$"; then
      bad "shared/$target" "no syscall stub for libRawClose"
    elif [ "$target" = x86_64-pc-windows-msvc ] &&
         ! { head=$(entryHead "$dll") && grep -q "push[[:space:]]*rdi" <<<"$head" && grep -q "push[[:space:]]*rsi" <<<"$head"; }; then
      bad "shared/$target" "the DLL entry does not save rdi and rsi (callee-saved on Win64)"
    elif [ "$target" = i686-pc-windows-msvc ] && llvm-readobj --coff-exports "$dll" | grep -q "Name: libRawClose"; then
      bad "shared/$target" "the i686 DLL exports libRawClose, which has no syscall on WOW64"
    else
      ok "shared/$target (linked; run skipped: needs Windows)"
    fi
  done
else
  echo "skip [e2e/shared/x86-windows] needs lld-link, llvm-readobj and llvm-objdump"
fi

# --- 3b. Linux arm64 and arm32 from any host -------------------------------------------------------------
# The Linux and generic-OS targets cross-build static programs (own `_start`, raw syscalls, `ld.lld`)
# and run them in a linux/arm64 or linux/arm/v7 container. Each binary is the container's command itself: under
# OrbStack the first exec from a shell inside a fresh bind mount can fail with "not found".
# name | expected exit code | expected stdout (a `grep -F` substring) | compiler flags
linux_programs=("exit|42|" "write|0|xlc e2e write" "packs|0|" "layout_attrs|0|" "many_args|0|" "atomics|0|"
  "float_to_int64|0|" "int64_to_float|0|" "const_globals|0|" "f32_ops|0|" "init_hooks|0|" "inline_asm|0|" "try_leave|0|" "try_panic|0|"
  "entry_args|0|" "layout_queries|0|" "literal_bitnot|0|" "asm_widths|0|" "asm_clobbers|0|"
  "reg_locals|0|" "incremental|42||--incremental")
if ! command -v docker >/dev/null 2>&1 || ! docker info >/dev/null 2>&1; then
  echo "skip [e2e/linux-arm64] no docker"
elif ! command -v ld.lld >/dev/null 2>&1; then
  echo "skip [e2e/linux-arm64] no ld.lld"
else
  for target in aarch64-unknown-linux-gnu aarch64-unknown armv7-unknown-linux-gnueabihf armv7-unknown \
      thumbv7-unknown-linux-gnueabihf x86_64-unknown-linux-gnu x86_64-unknown i686-unknown-linux-gnu i686-unknown; do
    platform=linux/arm64
    case "$target" in armv7* | thumbv7*) platform=linux/arm/v7 ;; x86_64*) platform=linux/amd64 ;; i686*) platform=linux/386 ;; esac
    dockerRuns "$platform" || continue
    for row in "${linux_programs[@]}"; do
      IFS='|' read -r name code want flags <<<"$row"
      bin="$work/linux-$target-$name"
      # shellcheck disable=SC2086 # the flags column is a list of words
      if ! "$xlc" "$here/$name.xl" $flags --target "$target" -o "$bin" 2>"$work/l.err"; then
        bad "$target/$name" "build"; cat "$work/l.err"; continue
      fi
      out=$(docker run --rm --platform "$platform" -v "$work":/w busybox "/w/$(basename "$bin")" 2>&1); got=$?
      if [ "$got" != "$code" ]; then bad "$target/$name" "exit $got, want $code"; echo "$out"
      elif [ -n "$want" ] && ! grep -qF "$want" <<<"$out"; then bad "$target/$name" "stdout lacks '$want'"; echo "$out"
      else ok "$target/$name"; fi
    done
    # two_libs.xl linked with two library objects of xlc: the `@init` hooks of every object must run, not
    # only those of the object whose `_xl_initAll` the linker kept.
    if ! "$xlc" "$here/two_libs_a.xl" --emit=obj --allow W0301 --target "$target" -o "$work/tl-$target-a.o" \
           2>"$work/l.err" ||
       ! "$xlc" "$here/two_libs_b.xl" --emit=obj --target "$target" -o "$work/tl-$target-b.o" 2>"$work/l.err" ||
       ! "$xlc" "$here/two_libs.xl" "$work/tl-$target-a.o" "$work/tl-$target-b.o" --allow W0301 --target "$target" \
           -o "$work/linux-$target-two_libs" 2>"$work/l.err"; then
      bad "$target/two_libs" "build"; cat "$work/l.err"; continue
    fi
    docker run --rm --platform "$platform" -v "$work":/w busybox "/w/linux-$target-two_libs"; got=$?
    if [ "$got" = 0 ]; then ok "$target/two_libs"; else bad "$target/two_libs" "exit $got, want 0"; fi
    # The same library as an archive: two_libs_host.xl names it with `@library("two_libs")`, and xlc's
    # own linker finds libtwo_libs.a in the `-L` directory and links the members it needs, hooks included.
    ar_dir="$work/ar-$target"; mkdir -p "$ar_dir"
    if ! "$xlc" "$here/two_libs_a.xl" "$work/tl-$target-b.o" --emit=static --allow W0301 --target "$target" \
           -o "$ar_dir/libtwo_libs.a" 2>"$work/l.err" ||
       ! "$xlc" "$here/two_libs_host.xl" --target "$target" --link-arg -L"$ar_dir" \
           -o "$work/linux-$target-ar_host" 2>"$work/l.err"; then
      bad "$target/archive_lib" "build"; cat "$work/l.err"; continue
    fi
    docker run --rm --platform "$platform" -v "$work":/w busybox "/w/linux-$target-ar_host"; got=$?
    if [ "$got" = 0 ]; then ok "$target/archive_lib"; else bad "$target/archive_lib" "exit $got, want 0"; fi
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

# --- 5. --dump-layout -----------------------------------------------------------------------------------
# Without a type name it prints every non-generic struct and class of the root module (it printed nothing).
if ! "$xlc" "$here/layout_queries.xl" --dump-layout >"$work/layout.out" 2>&1; then
  bad "dump-layout" "failed"; cat "$work/layout.out"
elif ! grep -q "^type Pair size=16 align=8 " "$work/layout.out"; then
  bad "dump-layout" "no layout of Pair"; cat "$work/layout.out"
else ok "dump-layout"; fi

echo "e2e: $pass passed, $fail failed"
[ "$fail" = 0 ]
