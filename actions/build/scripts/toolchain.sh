#!/usr/bin/env bash
# Installs the xlc and stdlib releases of the plan into TOOLCHAIN_DIR, unless they are there
# already (restored from the Actions cache, or kept by a self-hosted runner), and checks each
# archive against its release's checksums.txt. Outputs the paths.
#
# Release assets (hasirciogluhq/xlc and hasirciogluhq/xl-std):
#   xlc_<v>_<os>_<arch>.tar.gz   (.zip on Windows), holding xlc / xlc.exe at the top
#   xl-std_<v>.tar.gz            holding xl-std_<v>/, the stdlib's import root
set -euo pipefail
. "$GITHUB_ACTION_PATH/scripts/lib.sh"

out() { echo "$1=$2" >>"$GITHUB_OUTPUT"; }

os="$(host_os)"
arch="$(host_arch)"
dir="$(native_path "$TOOLCHAIN_DIR")"
mkdir -p "$dir"
scratch="$(native_path "$RUNNER_TEMP")/xlang-download"
rm -rf "$scratch"
mkdir -p "$scratch"

# Unpacks archive $1 into directory $2.
unpack() {
  case "$1" in
    *.zip)
      if command -v unzip >/dev/null 2>&1; then
        unzip -q -o "$1" -d "$2"
      else
        pwsh -NoProfile -Command "Expand-Archive -Force -LiteralPath '$1' -DestinationPath '$2'"
      fi
      ;;
    *) untar "$1" "$2" ;;
  esac
}

# GNU tar (Git Bash) reads `C:/x` as a remote host unless told the file is local.
untar() {
  if [ "$os" = windows ]; then tar --force-local -xzf "$1" -C "$2"; else tar -xzf "$1" -C "$2"; fi
}

# Downloads release asset $2 of repo $1 at tag $3 and checks it; prints its path.
download_checked() {
  local base="${GITHUB_SERVER_URL:-https://github.com}/$1/releases/download/$3"
  fetch "$base/checksums.txt" "$scratch/$2.sums" || die "cannot download checksums.txt of $1 $3"
  fetch "$base/$2" "$scratch/$2" || die "cannot download $2 of $1 $3"
  local want got
  want="$(checksum_for "$scratch/$2.sums" "$2")"
  [ -n "$want" ] || die "checksums.txt of $1 $3 has no line for $2"
  got="$(sha256_of "$scratch/$2")"
  [ "$want" = "$got" ] || die "$2: the checksum does not match ($got, want $want)"
  printf '%s\n' "$scratch/$2"
}

# xlc
exe=""
[ "$os" = windows ] && exe=".exe"
if [ "$XLC_VERSION" = path ]; then
  xlc="$(cd "$IN_WORKDIR" && abs_path "$IN_XLC_PATH")"
  [ -f "$xlc" ] || die "xlc-path: \`$IN_XLC_PATH\` is not a file"
else
  xlc="$dir/xlc$exe"
  if [ -x "$xlc" ] && [ "$("$xlc" --version 2>/dev/null || true)" = "$XLC_VERSION" ]; then
    note "xlc $XLC_VERSION from the cache"
  else
    [ "$os" = windows ] && ext=zip || ext=tar.gz
    archive="xlc_${XLC_VERSION}_${os}_${arch}.$ext"
    file="$(download_checked hasirciogluhq/xlc "$archive" "v$XLC_VERSION")"
    unpack "$file" "$scratch"
    mv -f "$scratch/xlc$exe" "$xlc"
    chmod +x "$xlc"
    note "xlc $XLC_VERSION installed"
  fi
fi
"$xlc" --version >/dev/null || die "\`$xlc\` does not run on this runner"

# The stdlib
std_dir=""
case "$STD_VERSION" in
  none) ;;
  path)
    std_dir="$(cd "$IN_WORKDIR" && abs_path "$IN_STD_PATH")"
    [ -f "$std_dir/index.xl" ] || die "std-path: \`$IN_STD_PATH\` holds no index.xl"
    ;;
  *)
    std_dir="$dir/xl-std_$STD_VERSION"
    if [ -f "$std_dir/index.xl" ]; then
      note "stdlib $STD_VERSION from the cache"
    else
      file="$(download_checked hasirciogluhq/xl-std "xl-std_$STD_VERSION.tar.gz" "v$STD_VERSION")"
      rm -rf "$std_dir"
      untar "$file" "$dir"
      [ -f "$std_dir/index.xl" ] || die "xl-std_$STD_VERSION.tar.gz holds no xl-std_$STD_VERSION/index.xl"
      note "stdlib $STD_VERSION installed"
    fi
    ;;
esac
rm -rf "$scratch"

out xlc "$xlc"
out xlc-version "$XLC_VERSION"
out std-dir "$std_dir"
out std-version "$STD_VERSION"
