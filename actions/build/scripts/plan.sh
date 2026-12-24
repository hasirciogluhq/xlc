#!/usr/bin/env bash
# The plan of one run of the build action (actions/build/action.yml): the toolchain versions,
# where the toolchain and the cache live, the cache keys and the artifact name. Writes step
# outputs only; downloads nothing but release lists.
#
# Cache keys (docs/build-action.md, "Cache"):
#   toolchain  <prefix>-toolchain-<os>-<arch>-xlc<v>-std<v>
#   objects    <prefix>-objects-<os>-<arch>-<target>-xlc<v>-std<v>-<flags>[-<suffix>]-<sources>-<run>-<attempt>
#   unit       <prefix>-unit-<os>-<arch>-<target>-xlc<v>-std<v>-<flags>[-<suffix>]
# xlc names every object by the hash of its module, the flags and the compiler itself
# (docs/units.md), so an object restored from a near key is either right or never read.
set -euo pipefail
. "$GITHUB_ACTION_PATH/scripts/lib.sh"

out() { echo "$1=$2" >>"$GITHUB_OUTPUT"; }

case "$IN_CACHE" in incremental | unit | none) ;; *) die "cache: \`$IN_CACHE\` is not incremental, unit or none" ;; esac
case "$IN_EMIT" in exe | static | shared | obj) ;; *) die "emit: \`$IN_EMIT\` is not exe, static, shared or obj" ;; esac
case "$IN_UPLOAD" in always | success | never) ;; *) die "upload: \`$IN_UPLOAD\` is not always, success or never" ;; esac
case "$IN_OPTIMIZE" in 0 | 1 | 2 | 3) ;; *) die "optimize: \`$IN_OPTIMIZE\` is not 0..3" ;; esac

host_os="$(host_os)"
host_arch="$(host_arch)"

# Versions: a path stands for itself; a release spec is resolved through the GitHub API.
if [ -n "$IN_XLC_PATH" ]; then
  xlc_version=path
else
  xlc_version="$(resolve_release hasirciogluhq/xlc "$IN_XLC_VERSION" "$host_os-$host_arch")"
fi
if [ "$IN_STD" != true ]; then
  std_version=none
elif [ -n "$IN_STD_PATH" ]; then
  std_version=path
else
  std_version="$(resolve_release hasirciogluhq/xl-std "$IN_STD_VERSION")"
fi
note "xlc $xlc_version, stdlib $std_version, host $host_os-$host_arch"
out xlc-version "$xlc_version"
out std-version "$std_version"

# The toolchain lives in the runner's tool cache, so a self-hosted runner keeps it between jobs.
tool_root="${RUNNER_TOOL_CACHE:-$RUNNER_TEMP}/xlang"
out toolchain-dir "$tool_root/xlc-$xlc_version-std-$std_version"
if [ "$xlc_version" != path ] || { [ "$std_version" != path ] && [ "$std_version" != none ]; }; then
  out toolchain-key "$IN_PREFIX-toolchain-$host_os-$host_arch-xlc$xlc_version-std$std_version"
else
  out toolchain-key ""
fi

# The target: its spelling in keys and names, and its OS for the output file names.
target_name="${IN_TARGET:-$host_os-$host_arch}"
target_os="$(target_os "${IN_TARGET}" "$host_os")"
out target-os "$target_os"

# The flags that change what xlc writes; a path toolchain is keyed by its file's hash.
flags_text="target=$IN_TARGET|O=$IN_OPTIMIZE|std=$IN_STD|$IN_FLAGS"
if [ "$xlc_version" = path ]; then flags_text="$flags_text|xlc=$(sha256_of "$(abs_path "$IN_XLC_PATH")")"; fi
flags_hash="$(printf '%s' "$flags_text" | sha256_stdin | cut -c1-16)"
suffix="${IN_SUFFIX:+-$IN_SUFFIX}"
base="$host_os-$host_arch-$target_name-xlc$xlc_version-std$std_version-$flags_hash$suffix"

cache_dir="$RUNNER_TEMP/xlang-cache/$IN_CACHE"
case "$IN_CACHE" in
  incremental)
    sources="${SOURCE_HASH:-nosources}"
    sources="${sources:0:16}"
    out cache-key "$IN_PREFIX-objects-$base-$sources-$GITHUB_RUN_ID-${GITHUB_RUN_ATTEMPT:-1}"
    # Newest entry of the same sources first (a re-run, another job of the run), else the newest
    # of the same toolchain and flags.
    {
      echo "cache-restore-keys<<XLANG_EOF"
      echo "$IN_PREFIX-objects-$base-$sources-"
      echo "$IN_PREFIX-objects-$base-"
      echo "XLANG_EOF"
    } >>"$GITHUB_OUTPUT"
    out cache-source-prefix "$IN_PREFIX-objects-$base-$sources-"
    ;;
  unit)
    if [ "$IN_STD" = true ]; then
      out cache-key "$IN_PREFIX-unit-$base"
    else
      note "cache: unit needs the stdlib; no cache"
      out cache-key ""
    fi
    out cache-restore-keys ""
    out cache-source-prefix ""
    ;;
  none)
    out cache-key ""
    out cache-restore-keys ""
    out cache-source-prefix ""
    ;;
esac
out cache-dir "$cache_dir"
out cache-mode "$IN_CACHE"

workdir="$(abs_path "$IN_WORKDIR")"
out output-dir "$workdir/$IN_OUTPUT_DIR"
out artifact-name "${IN_ARTIFACT_NAME:-$IN_PREFIX-$target_name}"
