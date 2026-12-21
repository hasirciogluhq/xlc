#!/usr/bin/env bash
# The build cache around the build step.
#   cache.sh restored   after the restore: what was restored (exact, partial, none) and a listing
#                       hash of the directory to compare against later.
#   cache.sh changed    after the build, also after a failure or a cancel: whether the directory
#                       differs from the restored one, so an unchanged cache is not saved again.
# Scratch objects (`*.tmp`, docs/units.md "Object cache") of a killed xlc are deleted first: they
# are never read and need not be stored.
set -euo pipefail
. "$GITHUB_ACTION_PATH/scripts/lib.sh"

out() { echo "$1=$2" >>"$GITHUB_OUTPUT"; }

dir="$(native_path "$CACHE_DIR")"
mkdir -p "$dir"
find "$dir" -type f -name '*.tmp' -exec rm -f {} + 2>/dev/null || true

# The names and sizes of the files below the cache, as one hash; the count goes to the log.
listing() {
  (cd "$dir" && find . -type f -exec wc -c {} + 2>/dev/null | grep -v ' total$' | sort -k2) | sha256_stdin
}
count() { find "$dir" -type f | wc -l | tr -d ' '; }

case "$1" in
  restored)
    hit=none
    if [ -n "${MATCHED:-}" ]; then
      if [ "$MATCHED" = "$CACHE_KEY" ] || { [ -n "${SOURCE_PREFIX:-}" ] && [ "${MATCHED#"$SOURCE_PREFIX"}" != "$MATCHED" ]; }; then
        hit=exact
      else
        hit=partial
      fi
    fi
    note "cache: $hit (${MATCHED:-nothing restored}), $(count) files"
    out hit "$hit"
    out listing "$(listing)"
    ;;
  changed)
    now="$(listing)"
    if [ "$(count)" -gt 0 ] && [ "$now" != "${BEFORE:-}" ]; then
      note "cache: changed, $(count) files; saving"
      out changed true
    else
      note "cache: unchanged; not saved"
      out changed false
    fi
    ;;
  *) die "cache.sh: unknown command $1" ;;
esac
