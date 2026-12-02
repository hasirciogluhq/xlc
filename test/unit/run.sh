#!/bin/bash
# Unit tests of the compiler: every `*.test.xl` here is an xlang program that checks a language
# form whose result is the same on every OS and CPU. `xl test` builds each with the given xlc and
# the stdlib of xlang.toml and runs it.
#   test/unit/run.sh [path/to/xlc] [xl test flags...]   (default: build/xlc)
set -u
here=$(cd "$(dirname "$0")" && pwd)
xlc=${1:-build/xlc}
[ $# -gt 0 ] && shift
case "$xlc" in */*) xlc="$(cd "$(dirname "$xlc")" && pwd)/$(basename "$xlc")" ;; esac
cd "$here/../.." || exit 1
XLC="$xlc" exec xl test "$@" test/unit
