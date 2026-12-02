#!/bin/bash
# Unit tests of the compiler: results that are the same on every OS and CPU.
#   test/unit/run.sh [path/to/xlc] [xl test flags...]   (default: build/xlc)
#
# 1. diag/: programs the compiler must reject. `xlc --check` (no code generation, no linker) exits
#    1, names the error code of the row, and does not crash.
# 2. *.test.xl: xlang programs on std/testing. `xl test` builds each with the given xlc and the
#    stdlib of xlang.toml and runs it.
set -u
here=$(cd "$(dirname "$0")" && pwd)
xlc=${1:-build/xlc}
[ $# -gt 0 ] && shift
case "$xlc" in */*) xlc="$(cd "$(dirname "$xlc")" && pwd)/$(basename "$xlc")" ;; esac
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
fail=0

# file in diag/ | the error code
diagnostics=(
  "memory_order|E0401"
  "syntax_error|E0002"
  "static_drop|E0766"
  "bad_override|E0712"
  "byte_array_long|E0717"
  "two_entries|E0753"
  "entry_params|E0752"
  "entry_generic|E0752"
  "init_params|E0729"
  "fini_result|E0729"
  "init_method|E0729"
  "slice_readonly|E0716"
  "const_assign|E0716"
  "str_write|E0716"
  "iface_stack|E0760"
  "impl_param|E0732"
  "impl_no_fit|E0709"
  "impl_ambiguous|E0403"
)
for row in "${diagnostics[@]}"; do
  IFS='|' read -r name code <<<"$row"
  "$xlc" "$here/diag/$name.xl" --check >"$work/diag.err" 2>&1; got=$?
  if [ "$got" != 1 ]; then echo "FAIL [unit/diag/$name] exit $got, want 1"; cat "$work/diag.err"; fail=1
  elif ! grep -qF "error[$code]" "$work/diag.err"; then echo "FAIL [unit/diag/$name] no $code"; cat "$work/diag.err"; fail=1
  else echo "ok   [unit/diag/$name]"; fi
done

cd "$here/../.." || exit 1
XLC="$xlc" xl test "$@" test/unit || fail=1
exit $fail
