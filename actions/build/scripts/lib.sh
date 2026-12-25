#!/usr/bin/env bash
# Helpers of the build action's scripts. Bash 3.2 (macOS) compatible: no associative arrays, no
# globstar, no ${x,,}. On Windows the scripts run in Git Bash; every path handed to xlc or to an
# action is in the mixed form C:/a/b (cygpath -m), which both Windows programs and bash accept.

note() { echo "xlang: $*"; }
# On stderr, so a die inside $(...) still reaches the log (the runner reads commands on both).
die() {
  echo "::error title=xlang build::$*" >&2
  exit 1
}

# A path in the form both bash and Windows programs read (unchanged off Windows).
native_path() {
  if command -v cygpath >/dev/null 2>&1; then cygpath -m "$1"; else printf '%s\n' "$1"; fi
}

# The absolute form of a path that may not exist yet, relative to the current directory.
abs_path() {
  local p
  p="$(native_path "$1")"
  case "$p" in
    /* | [A-Za-z]:/*) ;;
    *) p="$(native_path "$PWD")/$p" ;;
  esac
  # Drop `/./` and a trailing `/.`.
  while :; do
    case "$p" in
      */./*) p="${p%%/./*}/${p#*/./}" ;;
      */.) p="${p%/.}" ;;
      *) break ;;
    esac
  done
  printf '%s\n' "$p"
}

# Host as the release archives name it.
host_os() {
  case "${RUNNER_OS:-$(uname -s)}" in
    Linux) echo linux ;;
    macOS | Darwin) echo darwin ;;
    Windows | MINGW* | MSYS*) echo windows ;;
    *) die "unsupported runner OS ${RUNNER_OS:-$(uname -s)}" ;;
  esac
}
host_arch() {
  case "${RUNNER_ARCH:-$(uname -m)}" in
    X64 | x86_64 | amd64) echo amd64 ;;
    ARM64 | arm64 | aarch64) echo arm64 ;;
    *) die "unsupported runner architecture ${RUNNER_ARCH:-$(uname -m)}" ;;
  esac
}

# The OS a target triple builds for (README.md of xlc: a triple without an OS is Linux); the host
# OS for an empty triple.
target_os() {
  case "$1" in
    "") echo "$2" ;;
    *windows* | *msvc*) echo windows ;;
    *apple* | *darwin* | *macos*) echo darwin ;;
    *) echo linux ;;
  esac
}

sha256_stdin() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum | cut -d' ' -f1; else shasum -a 256 | cut -d' ' -f1; fi
}
sha256_of() { sha256_stdin <"$1"; }

# GET of a GitHub API path, with the token when there is one, retried on a network failure.
gh_api() {
  local i
  for i in 1 2 3 4; do
    if curl -fsSL --retry 2 \
      -H "Accept: application/vnd.github+json" \
      ${GH_TOKEN:+-H "Authorization: Bearer $GH_TOKEN"} \
      "${GITHUB_API_URL:-https://api.github.com}/$1"; then
      return 0
    fi
    sleep $((i * 3))
  done
  return 1
}

# A download to a file, retried.
fetch() {
  local i
  for i in 1 2 3 4; do
    if curl -fsSL --retry 2 -o "$2" "$1"; then return 0; fi
    sleep $((i * 3))
  done
  return 1
}

# The version (without `v`) a release spec names in REPO: latest (newest stable, else newest
# pre-release), latest-stable, latest-rc, or a version with or without `v`. Only `vX.Y.Z[-...]`
# tags count, and only once their checksums.txt is uploaded, so a release still being published
# is passed over. HOST (`<os>-<arch>`, optional) passes over a release with no archive for it. The
# API does not list by date (rc.9 before rc.10): newest = published last.
# Usage: resolve_release REPO SPEC [HOST]
resolve_release() {
  local repo="$1" spec="$2" asset="" filter list
  [ -z "${3:-}" ] || asset="_${3/-/_}."
  case "$spec" in
    latest) filter='(map(select(.prerelease | not)) | last) // (map(select(.prerelease)) | last) | .tag_name // empty' ;;
    latest-stable) filter='map(select(.prerelease | not)) | last | .tag_name // empty' ;;
    latest-rc) filter='map(select(.prerelease)) | last | .tag_name // empty' ;;
    *)
      printf '%s\n' "${spec#v}"
      return 0
      ;;
  esac
  list="$(gh_api "repos/$repo/releases?per_page=50")" || die "cannot list the releases of $repo"
  local tag
  tag="$(printf '%s' "$list" | jq -r "map(select((.draft | not) and (.tag_name | test(\"^v[0-9]\")) and any(.assets[]; .name == \"checksums.txt\") and any(.assets[]; .name | contains(\"$asset\")))) | sort_by(.published_at) | $filter")"
  [ -n "$tag" ] || die "$repo has no release for \`$spec\`"
  printf '%s\n' "${tag#v}"
}

# The line of checksums.txt (file $1) for archive $2, its hash only.
checksum_for() {
  awk -v f="$2" '$2 == f || $2 == "*" f { print $1 }' "$1"
}
