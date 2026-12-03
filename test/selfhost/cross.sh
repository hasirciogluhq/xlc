#!/bin/bash
# Cross-target self-host check, run by hand on a Mac (CI does not run it; CI runs test/selfhost/run.sh,
# the native chain, on each runner). For each target the compiler under test cross-builds xlc from
# this tree for the target (stage 1x). Stage 1x runs in the target's environment and builds xlc
# again (stage 2); stage 2 builds stage 3 and stage 3 builds stage 4, there. Checks:
#   fixpoint   stages 2, 3 and 4 are the same bytes.
#   host       stage 1x (made on the host) and stage 2 (made on the target) are the same bytes: the
#              same source compiled for the same target. When the two linkers differ, the object
#              xlc handed to each linker is compared instead.
#   test/selfhost/cross.sh [-k DIR] [path/to/xlc] [TARGET...]
# path/to/xlc defaults to $XLC, else `xlc` on PATH. TARGET is one of macos-x86_64, linux-x86_64,
# linux-arm64, windows-x86_64; the default is all four. -k DIR keeps the stages and their logs in
# DIR (else they go to a temporary directory that is removed); a target's old stages in DIR are
# removed first, so a stage that writes nothing cannot pass on a file of an earlier run. A target
# whose environment is missing here is skipped, not failed.
#
# The environments:
#   macos-x86_64    x86_64-apple-darwin under Rosetta (`arch -x86_64`), on an arm64 Mac. A Rosetta
#                   process cannot run the arm64 /usr/bin/cc the linker driver calls, so `cc` on PATH
#                   is a wrapper, `arch -arm64 /usr/bin/cc`. The wrapper also keeps a copy of the
#                   object it links.
#   linux-x86_64    x86_64- and aarch64-unknown-linux-gnu in Docker (`--platform linux/amd64` or
#   linux-arm64     `linux/arm64`; through Rosetta or qemu when the CPU is not the Mac's). The image
#                   is xlc-selfhost-lld:<arch>, alpine:3.22 with its `lld` package (the static link
#                   needs `ld.lld` or GNU `ld`); it is built on first use, which needs the network
#                   once. The tree, the stdlib, the module roots and the work directory are mounted
#                   at their host paths, so every stage sees the same paths.
#   windows-x86_64  x86_64-pc-windows-msvc under CrossOver: `cxrun EXE -- ARGS` runs a 64-bit Windows
#                   program in the bottle, where a Mac path P is Z:P. The link needs lld-link.exe and
#                   llvm-dlltool.exe as Windows programs. Set XLC_WIN_LLVM to a Mac directory holding
#                   them; it is put on the Windows PATH through WINEPATH. The bin/ of the LLVM
#                   Windows installer works: `7zz e LLVM-<version>-win64.exe bin/lld-link.exe
#                   bin/llvm-dlltool.exe`. Without XLC_WIN_LLVM, xlc.exe looks where it always looks
#                   (PATH, C:/Program Files/LLVM/bin); when it finds no linker the target is skipped.
# The host compiler needs the cross tools of each target: `ld.lld` for Linux, `lld-link` and
# `llvm-dlltool` for Windows. The stdlib and module flags are the ones `xl build` passes for this
# project (`xl env --json`).
set -u
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd -P)
all="macos-x86_64 linux-x86_64 linux-arm64 windows-x86_64"

keep=
if [ "${1:-}" = -k ]; then keep=${2:?-k needs a directory}; shift 2; fi
xlc=${XLC:-xlc}
case " $all " in *" ${1:-} "*) ;; *) [ $# -gt 0 ] && { xlc=$1; shift; } ;; esac
case "$xlc" in */*) xlc="$(cd "$(dirname "$xlc")" && pwd)/$(basename "$xlc")" ;; esac
targets=${*:-$all}
for t in $targets; do
  case " $all " in *" $t "*) ;; *) echo "FAIL [cross] unknown target $t (one of: $all)"; exit 2 ;; esac
done
if [ "$(uname -s)" != Darwin ]; then echo "FAIL [cross] runs on macOS only"; exit 2; fi

if [ -n "$keep" ]; then
  mkdir -p "$keep" && work=$(cd "$keep" && pwd -P) || exit 2
else
  work=$(cd "$(mktemp -d)" && pwd -P)
  trap 'rm -rf "$work"' EXIT
fi
pass=0; fail=0; skip=0
ok()   { echo "ok   [cross/$1]"; pass=$((pass + 1)); }
bad()  { echo "FAIL [cross/$1] $2"; fail=$((fail + 1)); }
skip() { echo "skip [cross/$1] $2"; skip=$((skip + 1)); }

# The "arguments" array of `xl env --json`, as in run.sh. The directory of every `-M NAME=DIR` is
# made physical (no symlink): Docker mounts it and CrossOver names it as Z:DIR.
json=$(cd "$root" && xl env --json src/main.xl) || { echo "FAIL [cross] xl env"; exit 1; }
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
dirs=()        # the module roots, physical
for ((i = 0; i < ${#args[@]}; i++)); do
  if [ "${args[i]}" = -M ] && [ $((i + 1)) -lt ${#args[@]} ]; then
    name=${args[i + 1]%%=*}
    dir=$(cd "${args[i + 1]#*=}" && pwd -P) || { echo "FAIL [cross] no module root ${args[i + 1]}"; exit 1; }
    args[i + 1]="$name=$dir"
    dirs+=("$dir")
  fi
done

# Stage 1x: the compiler under test builds xlc for $2 on the host into $3. $4, when given, is one
# more flag (a linker argument).
crossBuild() {
  local name=$1 triple=$2 out=$3
  mkdir -p "$(dirname "$out")"
  if ! (cd "$root" && "$xlc" src/main.xl "${args[@]}" --target "$triple" ${4:+"$4"} -o "$out") \
       >"$work/$name/stage1x.log" 2>&1 || [ ! -s "$out" ]; then
    bad "$name/stage1x" "the host compiler does not build xlc for $triple"
    sed -n 1,40p "$work/$name/stage1x.log"
    return 1
  fi
  ok "$name/stage1x"
}

# The fixpoint and host checks of target $1, whose images are $work/$1/stageN/$2. $3 names the
# object each stage linked, relative to its stage directory ("" = none kept).
compare() {
  local name=$1 file=$2 obj=$3 d=$work/$1
  if cmp -s "$d/stage2/$file" "$d/stage3/$file" && cmp -s "$d/stage3/$file" "$d/stage4/$file"; then
    ok "$name/fixpoint"
  else
    bad "$name/fixpoint" "stages 2, 3 and 4 differ"
  fi
  if cmp -s "$d/stage1x/$file" "$d/stage2/$file"; then
    ok "$name/host (the images are the same bytes)"
  elif [ -n "$obj" ] && [ -s "$d/stage1x/$obj" ] && [ -s "$d/stage2/$obj" ]; then
    if cmp -s "$d/stage1x/$obj" "$d/stage2/$obj"; then
      ok "$name/host (the objects are the same bytes; the two linkers differ)"
    else
      bad "$name/host" "the host and the target compile xlc to different objects ($d/stage1x/$obj, $d/stage2/$obj)"
    fi
  else
    bad "$name/host" "the images of stage 1x and stage 2 differ, and no object to compare"
  fi
}

# The object an lld link put into its --reproduce tar $1 (the member ending in .tmp.o) is written to $2.
fromRepro() {
  local member
  member=$(tar -tf "$1" 2>/dev/null | grep '\.tmp\.o$' | head -1)
  [ -n "$member" ] && tar -xOf "$1" "$member" >"$2"
}

# --- macOS x86-64 under Rosetta -----------------------------------------------------------------------
macosX86() {
  local name=macos-x86_64 d=$work/macos-x86_64 prev s
  if [ "$(uname -m)" != arm64 ]; then skip "$name" "needs an arm64 Mac (on an Intel Mac this is the native chain of run.sh)"; return; fi
  if ! arch -x86_64 /usr/bin/true 2>/dev/null; then skip "$name" "Rosetta is not installed"; return; fi
  rm -rf "$d"; mkdir -p "$d/bin"
  # The cc wrapper: keeps a copy of the object xlc links (out.tmp.o -> out.o), then runs the arm64 cc.
  printf '%s\n' '#!/bin/sh' 'for a; do case "$a" in *.tmp.o) cp "$a" "${a%.tmp.o}.o" ;; esac; done' \
    'exec arch -arm64 /usr/bin/cc "$@"' >"$d/bin/cc"
  chmod +x "$d/bin/cc"
  PATH="$d/bin:$PATH" crossBuild "$name" x86_64-apple-darwin "$d/stage1x/xlc" || return
  prev=$d/stage1x/xlc
  for s in 2 3 4; do
    mkdir -p "$d/stage$s"
    if ! (cd "$root" && PATH="$d/bin:$PATH" arch -x86_64 "$prev" src/main.xl "${args[@]}" -o "$d/stage$s/xlc") \
         >"$d/stage$s.log" 2>&1 || [ ! -s "$d/stage$s/xlc" ]; then
      bad "$name/stage$s" "build under Rosetta"; sed -n 1,40p "$d/stage$s.log"; return
    fi
    ok "$name/stage$s"
    prev=$d/stage$s/xlc
  done
  compare "$name" xlc xlc.o
}

# --- Linux in Docker ----------------------------------------------------------------------------------
# $1 the target name, $2 the triple, $3 the Docker platform.
linuxChain() {
  local name=$1 triple=$2 platform=$3 d=$work/$1 arch image prev s mounts=() m
  arch=${platform#linux/}
  image=xlc-selfhost-lld:$arch
  if ! command -v docker >/dev/null 2>&1 || ! docker info >/dev/null 2>&1; then skip "$name" "no docker"; return; fi
  if ! command -v ld.lld >/dev/null 2>&1; then skip "$name" "no ld.lld on the host for stage 1x"; return; fi
  if ! docker image inspect "$image" >/dev/null 2>&1; then
    echo "     [cross/$name] building the image $image (alpine:3.22 with lld)"
    if ! printf 'FROM alpine:3.22\nRUN apk add --no-cache lld\n' |
         docker build -q --platform "$platform" -t "$image" - >"$work/$name.image.log" 2>&1; then
      skip "$name" "cannot build the image $image (cannot run $platform containers here, or no network)"
      sed -n 1,20p "$work/$name.image.log"; return
    fi
  fi
  rm -rf "$d"; mkdir -p "$d"
  # stage 1x and stage 2 also leave a --reproduce tar: the linker's inputs, xlc's object among them.
  crossBuild "$name" "$triple" "$d/stage1x/xlc" "--link-arg=--reproduce=$d/stage1x/repro.tar" || return
  for m in "$root" ${dirs[@]+"${dirs[@]}"}; do mounts+=(-v "$m:$m:ro"); done
  prev=$d/stage1x/xlc
  for s in 2 3 4; do
    mkdir -p "$d/stage$s"
    local extra=()
    [ "$s" = 2 ] && extra=("--link-arg=--reproduce=$d/stage2/repro.tar")
    # The binary is the container's command itself (see test/e2e/run.sh on OrbStack bind mounts).
    if ! docker run --rm --platform "$platform" "${mounts[@]}" -v "$d:$d" -w "$root" "$image" \
         "$prev" src/main.xl "${args[@]}" ${extra[@]+"${extra[@]}"} -o "$d/stage$s/xlc" >"$d/stage$s.log" 2>&1 ||
       [ ! -s "$d/stage$s/xlc" ]; then
      bad "$name/stage$s" "build in a $platform container"; sed -n 1,40p "$d/stage$s.log"; return
    fi
    ok "$name/stage$s"
    prev=$d/stage$s/xlc
  done
  fromRepro "$d/stage1x/repro.tar" "$d/stage1x/xlc.o"
  fromRepro "$d/stage2/repro.tar" "$d/stage2/xlc.o"
  compare "$name" xlc xlc.o
}

# --- Windows x86-64 under CrossOver -------------------------------------------------------------------
windowsX86() {
  local name=windows-x86_64 d=$work/windows-x86_64 prev s wargs=() i
  if ! command -v cxrun >/dev/null 2>&1; then skip "$name" "no cxrun (CrossOver)"; return; fi
  if ! command -v lld-link >/dev/null 2>&1 || ! command -v llvm-dlltool >/dev/null 2>&1; then
    skip "$name" "no lld-link or llvm-dlltool on the host for stage 1x"; return
  fi
  if [ -n "${XLC_WIN_LLVM:-}" ]; then
    local llvm
    llvm=$(cd "$XLC_WIN_LLVM" && pwd -P) || { bad "$name" "XLC_WIN_LLVM=$XLC_WIN_LLVM is no directory"; return; }
    if [ ! -f "$llvm/lld-link.exe" ] || [ ! -f "$llvm/llvm-dlltool.exe" ]; then
      bad "$name" "XLC_WIN_LLVM ($llvm) lacks lld-link.exe or llvm-dlltool.exe"; return
    fi
    export WINEPATH="Z:${llvm//\//\\}"
  fi
  rm -rf "$d"; mkdir -p "$d"
  crossBuild "$name" x86_64-pc-windows-msvc "$d/stage1x/xlc.exe" "--link-arg=/reproduce:$d/stage1x/repro.tar" || return
  # Inside the bottle every path is Z:<Mac path>.
  for ((i = 0; i < ${#args[@]}; i++)); do
    wargs+=("${args[i]}")
    if [ "${args[i]}" = -M ] && [ $((i + 1)) -lt ${#args[@]} ]; then
      i=$((i + 1)); wargs+=("${args[i]%%=*}=Z:${args[i]#*=}")
    fi
  done
  prev=$d/stage1x/xlc.exe
  for s in 2 3 4; do
    mkdir -p "$d/stage$s"
    local extra=()
    [ "$s" = 2 ] && extra=("--link-arg=/reproduce:Z:$d/stage2/repro.tar")
    if ! cxrun "$prev" -- "Z:$root/src/main.xl" "${wargs[@]}" ${extra[@]+"${extra[@]}"} -o "Z:$d/stage$s/xlc.exe" \
         >"$d/stage$s.log" 2>&1 || [ ! -s "$d/stage$s/xlc.exe" ]; then
      if grep -q "no COFF linker\|no import library tool" "$d/stage$s.log"; then
        skip "$name" "xlc.exe finds no lld-link.exe or llvm-dlltool.exe in the bottle; set XLC_WIN_LLVM"; return
      fi
      bad "$name/stage$s" "build under CrossOver"; sed -n 1,40p "$d/stage$s.log"; return
    fi
    ok "$name/stage$s"
    prev=$d/stage$s/xlc.exe
  done
  fromRepro "$d/stage1x/repro.tar" "$d/stage1x/xlc.o"
  fromRepro "$d/stage2/repro.tar" "$d/stage2/xlc.o"
  compare "$name" xlc.exe xlc.o
}

for t in $targets; do
  case "$t" in
    macos-x86_64) macosX86 ;;
    linux-x86_64) linuxChain linux-x86_64 x86_64-unknown-linux-gnu linux/amd64 ;;
    linux-arm64) linuxChain linux-arm64 aarch64-unknown-linux-gnu linux/arm64 ;;
    windows-x86_64) windowsX86 ;;
  esac
done
echo "cross: $pass passed, $fail failed, $skip skipped"
[ "$fail" = 0 ]
