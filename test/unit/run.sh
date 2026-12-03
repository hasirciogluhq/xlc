#!/bin/bash
# Unit tests of the compiler: results that are the same on every OS and CPU.
#   test/unit/run.sh [path/to/xlc] [xl test flags...]   (default: build/xlc)
#
# 1. diag/: programs the compiler must reject. `xlc --check` (no code generation, no linker) exits
#    1, names the error code of the row, and does not crash. The `warnings` rows are programs the
#    compiler must accept: `xlc --check` exits 0 and names the warning code of the row.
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
  "const_index_compound|E0716"
  "str_write|E0716"
  "iface_stack|E0760"
  "impl_param|E0732"
  "impl_no_fit|E0709"
  "impl_ambiguous|E0403"
  "float_too_large|E0001"
  "float_too_small|E0001"
  "lent_return|E0720"
  "lent_argument|E0720"
  "lent_nested|E0720"
  "select_field|E0720"
  "select_receiver|E0720"
  "tuple_field|E0720"
  "tuple_apart_place|E0720"
  "try_place|E0720"
  "init_literal|E0723"
  "init_new_literal|E0723"
  "init_literal_generic|E0723"
  "index_const|E0701"
  "index_const_expr|E0701"
  "index_const_ptr|E0701"
  "index_const_negative|E0701"
  "slice_const_end|E0701"
  "defer_try|E0761"
  "defer_try_arg|E0761"
  "struct_drop_field|E0721"
  "struct_drop_tuple|E0721"
  "struct_drop_generic|E0721"
  "global_drop|E0721"
  "array_drop_local|E0721"
  "array_drop_param|E0721"
  "array_drop_field|E0721"
  "array_drop_global|E0721"
  "array_drop_payload|E0721"
  "array_drop_generic|E0721"
  "array_drop_tuple_local|E0721"
  "array_drop_closure_param|E0721"
  "iface_no_impl|E0504"
  "iface_no_impl_inst|E0504"
  "iface_no_impl_generic|E0504"
  "iface_no_impl_cross|E0504"
  "impl_twice|E0731"
  "impl_twice_generic|E0731"
  "impl_twice_cross|E0731"
  "init_ret|E0722"
  "init_ret_generic|E0722"
  "drop_params|E0722"
  "drop_ret|E0722"
  "drop_virtual|E0722"
  "base_init|E0722"
  "base_init_cross|E0722"
  "enum_field|E0758"
  "enum_field_generic|E0758"
  "enum_field_cross|E0758"
  "enum_global|E0758"
  "hook_call|E0727"
  "entry_call|E0727"
  "hook_value|E0727"
  "variant_no_target|E0756"
  "variant_bare_no_target|E0756"
  "compare_by_value|E0779"
  "compare_impl_self|E0779"
  "compare_class|E0779"
  "compare_generic|E0779"
  "self_value_pointer|E0781"
  "self_value_deref|E0781"
  "enum_drop_array|E0759"
  "c_struct_value|E0778"
)
for row in "${diagnostics[@]}"; do
  IFS='|' read -r name code <<<"$row"
  "$xlc" "$here/diag/$name.xl" --check >"$work/diag.err" 2>&1; got=$?
  if [ "$got" != 1 ]; then echo "FAIL [unit/diag/$name] exit $got, want 1"; cat "$work/diag.err"; fail=1
  elif ! grep -qF "error[$code]" "$work/diag.err"; then echo "FAIL [unit/diag/$name] no $code"; cat "$work/diag.err"; fail=1
  else echo "ok   [unit/diag/$name]"; fi
done

# file in diag/ | the warning code (the program is accepted: exit 0)
warnings=(
  "next_by_value|W0770"
  "iter_and_next|W0771"
  "register_shadow|W0402"
  "layout/unknown|W0201"
  "layout/record_fields|W0202"
  "layout/record_scheme|W0203"
)
for row in "${warnings[@]}"; do
  IFS='|' read -r name code <<<"$row"
  "$xlc" "$here/diag/$name.xl" --check >"$work/diag.err" 2>&1; got=$?
  if [ "$got" != 0 ]; then echo "FAIL [unit/diag/$name] exit $got, want 0"; cat "$work/diag.err"; fail=1
  elif ! grep -qF "warning[$code]" "$work/diag.err"; then echo "FAIL [unit/diag/$name] no $code"; cat "$work/diag.err"; fail=1
  else echo "ok   [unit/diag/$name]"; fi
done

cd "$here/../.." || exit 1
XLC="$xlc" xl test "$@" test/unit || fail=1
exit $fail
