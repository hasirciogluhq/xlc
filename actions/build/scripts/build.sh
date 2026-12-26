#!/usr/bin/env bash
# Builds every entry of the build action with xlc, keeps going after a failed entry (so the cache
# gets every object that compiles), prunes the object cache after a build that succeeds, and
# writes the job summary. Ends with status 0 unless the action itself is misused: the build's
# outcome is the output `outcome`, so the cache and artifact steps run after a failure too.
#
# Cache modes (docs/build-action.md):
#   incremental  xlc --incremental --cache-dir CACHE/objects --shared-cache-dir CACHE/packages: one
#                object per module of the program, written as soon as it is compiled, named by the
#                hash of the module, the flags and the compiler (docs/units.md "Object cache"), and one
#                unit per package ("Ready units"). Each file is renamed into place whole, so
#                what a failed or killed build finished is reused by the next run.
#   unit         the stdlib as one prebuilt unit CACHE/std.xlu (xlc --emit=unit), read with
#                --unit; built only when the cache has none for this toolchain and flags.
set -euo pipefail
. "$GITHUB_ACTION_PATH/scripts/lib.sh"

out() { echo "$1=$2" >>"$GITHUB_OUTPUT"; }

cd "$IN_WORKDIR"
workdir="$(abs_path .)"
workspace="$(native_path "${GITHUB_WORKSPACE:-$workdir}")"
cache="$(native_path "$CACHE_DIR")"
output_dir="$(native_path "$OUTPUT_DIR")"
mkdir -p "$output_dir" "$cache"

# Arguments of every xlc call, in the order: optimization, target, stdlib, module roots, flags.
common=(-O "$IN_OPTIMIZE")
[ -n "$IN_TARGET" ] && common+=(--target "$IN_TARGET")
std_args=()
[ -n "$STD_DIR" ] && std_args=(-M "std=$STD_DIR" -DfeatureDefaultAllocator=true)
roots=()
while IFS= read -r line || [ -n "$line" ]; do
  line="$(printf '%s' "$line" | tr -d '\r' | sed 's/^[[:space:]]*//; s/[[:space:]]*$//')"
  [ -z "$line" ] && continue
  case "$line" in *=*) ;; *) die "module-roots: \`$line\` is not NAME=DIR" ;; esac
  roots+=(-M "${line%%=*}=$(abs_path "${line#*=}")")
done <<<"$IN_MODULE_ROOTS"
flags=()
while IFS= read -r line || [ -n "$line" ]; do
  line="$(printf '%s' "$line" | tr -d '\r')"
  # Split at white space on purpose: one argument per word.
  # shellcheck disable=SC2206
  words=($line)
  [ ${#words[@]} -gt 0 ] && flags+=("${words[@]}")
done <<<"$IN_FLAGS"
# `${a[@]+"${a[@]}"}`: an empty array under `set -u` is an error in bash before 4.4 (macOS).
cfg=("${common[@]}" ${std_args[@]+"${std_args[@]}"} ${roots[@]+"${roots[@]}"} ${flags[@]+"${flags[@]}"})

# The output file of entry NAME for the emit kind and the target's OS.
output_name() {
  case "$IN_EMIT:$TARGET_OS" in
    exe:windows) echo "$1.exe" ;;
    exe:*) echo "$1" ;;
    static:windows) echo "$1.lib" ;;
    static:*) echo "lib$1.a" ;;
    shared:windows) echo "$1.dll" ;;
    shared:darwin) echo "lib$1.dylib" ;;
    shared:*) echo "lib$1.so" ;;
    obj:windows) echo "$1.obj" ;;
    obj:*) echo "$1.o" ;;
  esac
}

# xlc's JSON diagnostics of a failed entry as annotations on the source lines. The paths xlc prints
# are relative to the working directory; annotations want them relative to the workspace.
annotate() {
  local rel=""
  case "$workdir/" in "$workspace"/*) rel="${workdir#"$workspace"}" && rel="${rel#/}" ;; esac
  "$XLC" "$@" --check --diag-format json --context 0 2>&1 >/dev/null |
    jq -R -r --arg rel "$rel" --arg ws "$workspace/" '
      fromjson? | select(.severity == "error" or .severity == "warning") | select(.suppressed | not) |
      (.labels[0] // {}) as $l |
      (($l.file // "") | if startswith("/") or test("^[A-Za-z]:/") then ltrimstr($ws)
        elif $rel == "" then . else $rel + "/" + . end) as $f |
      def esc: gsub("%"; "%25") | gsub("\r"; "%0D") | gsub("\n"; "%0A");
      def prop: gsub("%"; "%25") | gsub("\r"; "%0D") | gsub("\n"; "%0A") | gsub(":"; "%3A") | gsub(","; "%2C");
      "::\(if .severity == "error" then "error" else "warning" end) " +
      (if $f != "" then "file=\($f | prop),line=\($l.line // 1),col=\($l.column // 1)," +
        "endLine=\($l.endLine // $l.line // 1),endColumn=\($l.endColumn // $l.column // 1)," else "" end) +
      "title=xlc \(.code)::\((.message + (if .fix != "" then "\nfix: " + .fix else "" end)) | esc)"' || true
}

marker="$(native_path "$RUNNER_TEMP")/xlang-build-start"
rm -f "$marker"
touch "$marker"
# A file system with a coarse clock could give an object made in the same second the marker's
# time; one second apart makes `find -newer` exact.
sleep 1

extra=()
case "$MODE" in
  incremental)
    case "$IN_EMIT" in exe | static | shared) extra=(--incremental --cache-dir "$cache/objects") ;; esac
    mkdir -p "$cache/objects"
    # An xlc up to 1.0.0-rc.22 has no shared root and refuses the option.
    if [ "${#extra[@]}" -gt 0 ] && [[ "$("$XLC" --help)" == *--shared-cache-dir* ]]; then
      extra+=(--shared-cache-dir "$cache/packages")
    fi
    ;;
  unit)
    unit="$cache/std.xlu"
    if [ -n "$STD_DIR" ]; then
      if [ "${UNIT_HIT:-}" = true ] && [ -f "$unit" ]; then
        note "stdlib unit from the cache"
      else
        echo "::group::stdlib unit"
        rm -f "$unit"
        if ! "$XLC" --emit=unit std "${cfg[@]}" -o "$unit"; then
          echo "::endgroup::"
          out outcome failure
          die "the stdlib unit did not build with these flags; use cache: incremental or none"
        fi
        echo "::endgroup::"
      fi
      extra=(--unit "std=$unit")
    fi
    ;;
esac

# Every entry; a failure is recorded and the next entry still builds.
failed=0
built=0
summary=""
while IFS= read -r line || [ -n "$line" ]; do
  line="$(printf '%s' "$line" | tr -d '\r' | sed 's/^[[:space:]]*//; s/[[:space:]]*$//')"
  [ -z "$line" ] && continue
  case "$line" in
    *=*) name="${line%%=*}" && path="${line#*=}" ;;
    *) path="$line" && name="$(basename "$path")" && name="${name%.xl}" ;;
  esac
  [ -f "$path" ] || die "entries: \`$path\` is not a file below $workdir"
  file="$output_dir/$(output_name "$name")"
  args=("$path" --emit "$IN_EMIT" "${cfg[@]}")
  [ -n "$STD_DIR" ] && args+=(--import std)
  echo "::group::$path -> $file"
  start=$SECONDS
  status=0
  "$XLC" "${args[@]}" ${extra[@]+"${extra[@]}"} -o "$file" || status=$?
  took=$((SECONDS - start))
  echo "::endgroup::"
  if [ "$status" -eq 0 ]; then
    built=$((built + 1))
    size="$(wc -c <"$file" | tr -d ' ')"
    note "built $file ($size bytes, ${took}s)"
    summary="$summary| \`$path\` | \`$(basename "$file")\` | ok | $size | ${took}s |"$'\n'
  else
    failed=$((failed + 1))
    echo "::error title=xlang build::$path: xlc exited with $status"
    summary="$summary| \`$path\` | \`$(basename "$file")\` | **failed** ($status) | | ${took}s |"$'\n'
    if [ "$IN_ANNOTATIONS" = true ]; then annotate "${args[@]}"; fi
  fi
done <<<"$IN_ENTRIES"
[ $((built + failed)) -gt 0 ] || die "entries: no program root given"

# Objects this run compiled, and those its builds took from the cache (from the manifests).
compiled=""
reused=""
pruned=0
if [ "$MODE" = incremental ] && [ -d "$cache/objects" ]; then
  objects="$cache/objects"
  compiled="$(find "$objects" -type f \( -name '*.o' -o -name '*.obj' \) -newer "$marker" | wc -l | tr -d ' ')"
  manifests="$(find "$objects" -type f -name '*.objects' -newer "$marker")"
  used="$(native_path "$RUNNER_TEMP")/xlang-used"
  if [ -n "$manifests" ]; then
    # Read line by line: a path may hold spaces.
    printf '%s\n' "$manifests" | while IFS= read -r m; do tr -d '\r' <"$m"; done | sort -u >"$used"
    reused=$(($(wc -l <"$used" | tr -d ' ') - compiled))
    [ "$reused" -lt 0 ] && reused=0
  fi
  # Prune only when every entry built and wrote its manifest: an object no manifest names is then
  # one no build of this configuration uses. Old manifests go too.
  n_manifests=0
  [ -n "$manifests" ] && n_manifests="$(printf '%s\n' "$manifests" | wc -l | tr -d ' ')"
  if [ "$IN_PRUNE" = true ] && [ "$failed" -eq 0 ] && [ "${#extra[@]}" -gt 0 ]; then
    if [ "$n_manifests" -ge "$built" ]; then
      for f in "$objects"/*; do
        [ -f "$f" ] || continue
        leaf="$(basename "$f")"
        case "$leaf" in
          swept) ;; # xlc's note of when it last looked for old files
          *.objects | *.expansions) [ "$f" -nt "$marker" ] || { rm -f "$f" && pruned=$((pruned + 1)); } ;;
          *) grep -Fxq "$leaf" "$used" || { rm -f "$f" && pruned=$((pruned + 1)); } ;;
        esac
      done
      note "cache: pruned $pruned files no build of this run uses"
    else
      note "cache: not pruned (this xlc writes no object manifest; docs/units.md \"Object cache\")"
    fi
  fi
fi

outcome=success
[ "$failed" -eq 0 ] || outcome=failure
out outcome "$outcome"
out compiled "$compiled"
out reused "$reused"

{
  echo "### xlang build: $outcome"
  echo
  echo "xlc \`$("$XLC" --version 2>/dev/null || echo '?')\`, stdlib \`${STD_DIR:+$(basename "$STD_DIR")}\`, cache \`$MODE\`, target \`${IN_TARGET:-host}\`"
  if [ -n "$compiled" ]; then
    echo
    tail=""
    [ -n "$reused" ] && tail="$tail, $reused reused from the cache"
    [ "$pruned" -gt 0 ] && tail="$tail, $pruned pruned"
    echo "Objects: $compiled compiled$tail."
  fi
  echo
  echo "| Entry | Output | Result | Bytes | Time |"
  echo "| --- | --- | --- | --- | --- |"
  printf '%s' "$summary"
} >>"${GITHUB_STEP_SUMMARY:-/dev/null}"
