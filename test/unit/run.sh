#!/bin/bash
# Unit tests of the compiler: results that are the same on every OS and CPU.
#   test/unit/run.sh [path/to/xlc] [xl test flags...]   (default: build/xlc)
#
# 1. diag/: programs the compiler must refuse or warn about. Each program says what it expects
#    in comments, so a new test is one new file:
#      N = 6    // expect: error[E0716]         a diagnostic of this code on this line
#      N = 6    // expect: error[E0716]@5       ... at column 5 of this line
#      // expect-file: warning[W0301]           one of this code on any line, or on none
#      // expect-message: text                  the output holds this text
#    Several codes may follow one `expect:`. `xlc --check` (no code generation, no linker) must
#    report every expected diagnostic and no other error or warning, and exit 1 when an error is
#    expected, else 0. One code reported twice at the same line and column fails the program.
#    Every `.xl` file under diag/ is run, except `*_helper.xl` (a module other
#    programs import). A diagnostic reported in another file is matched by `expect-file` only.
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

# The expectations of a program: "L error[E0716] 6" for a line, "L error[E0716] 6:5" for a line
# and column, "F warning[W0301]" for the file.
expected() {
  awk '{
    kind = ""
    at = index($0, "// expect-file:")
    if (at > 0) { kind = "F"; rest = substr($0, at + 15) }
    else { at = index($0, "// expect:"); if (at > 0) { kind = "L"; rest = substr($0, at + 10) } }
    if (kind == "") next
    while (match(rest, /(error|warning)\[[EW][0-9]+\](@[0-9]+)?/)) {
      code = substr(rest, RSTART, RLENGTH)
      col = ""
      cut = index(code, "@")
      if (cut > 0) { col = ":" substr(code, cut + 1); code = substr(code, 1, cut - 1) }
      if (kind == "L") print "L " code " " NR col; else print "F " code
      rest = substr(rest, RSTART + RLENGTH)
    }
  }' "$1"
}

# The diagnostics of one `xlc --check` run: "A error[E0716] 6 5" (code, line, column). The line
# and column are 0 when the diagnostic has none or is in another file than `base`.
reported() {
  awk -v base="$1" '/^(error|warning)\[[EW][0-9]+\]/ {
    code = substr($0, 1, index($0, "]"))
    line = 0
    col = 0
    if ((getline nx) > 0 && match(nx, /:[0-9]+:[0-9]+[ \t\r]*$/)) {
      loc = substr(nx, RSTART + 1, RLENGTH - 1)
      split(loc, p, ":")
      if (index(nx, base ":" p[1] ":") > 0) { line = p[1]; col = p[2] + 0 }
    }
    print "A " code " " line " " col
  }' "$2"
}

# Compares the two lists. Prints what is missing or not expected; the last line is "want 0" or
# "want 1" (the exit status), or "bad" after a mismatch.
compare() {
  awk '
    $1 == "L" { wantLine[$2 " " $3] = 1; if ($2 ~ /^error/) err = 1; n++ }
    $1 == "F" { wantFile[$2] = 1; if ($2 ~ /^error/) err = 1; n++ }
    $1 == "A" { k = m++; got[k] = $2 " " $3; gotCol[k] = $2 " " $3 ":" $4 }
    END {
      bad = 0
      if (n == 0) { print "  no `// expect:` comment in the program"; bad = 1 }
      for (i = 0; i < m; i++) {
        split(got[i], g, " ")
        if (g[2] != 0 && (gotCol[i] in shown)) { print "  reported twice: " g[1] " on line " g[2]; bad = 1 }
        shown[gotCol[i]] = 1
        if (gotCol[i] in wantLine) seenLine[gotCol[i]] = 1
        else if (got[i] in wantLine) seenLine[got[i]] = 1
        else if (g[1] in wantFile) seenFile[g[1]] = 1
        else { print "  not expected: " g[1] " on line " g[2] " column " substr(gotCol[i], index(gotCol[i], ":") + 1); bad = 1 }
      }
      for (k in wantLine) if (!(k in seenLine)) { split(k, g, " "); sub(":", " column ", g[2]); print "  missing: " g[1] " on line " g[2]; bad = 1 }
      for (k in wantFile) if (!(k in seenFile)) { print "  missing: " k; bad = 1 }
      if (bad) print "bad"; else print "want " (err ? 1 : 0)
    }' "$1" "$2"
}

for file in "$here"/diag/*.xl "$here"/diag/*/*.xl; do
  [ -f "$file" ] || continue
  case "$file" in *_helper.xl) continue ;; esac
  name=${file#"$here/diag/"}; name=${name%.xl}
  "$xlc" "$file" --check >"$work/diag.err" 2>&1; got=$?
  expected "$file" >"$work/want"
  reported "$(basename "$file")" "$work/diag.err" >"$work/got"
  compare "$work/want" "$work/got" >"$work/cmp"
  # `// expect-message: text`: the output holds the text.
  grep -o '// expect-message: .*' "$file" | cut -c20- | while IFS= read -r text; do
    grep -qF -- "$text" "$work/diag.err" || echo "  missing message: $text"
  done >"$work/msg"
  if [ -s "$work/msg" ]; then { sed '$d' "$work/cmp"; cat "$work/msg"; echo bad; } >"$work/cmp2"; mv "$work/cmp2" "$work/cmp"; fi
  verdict=$(tail -n 1 "$work/cmp")
  if [ "$verdict" = bad ]; then
    echo "FAIL [unit/diag/$name]"; sed '$d' "$work/cmp"; cat "$work/diag.err"; fail=1
  elif [ "$verdict" != "want $got" ]; then
    echo "FAIL [unit/diag/$name] exit $got, $verdict"; cat "$work/diag.err"; fail=1
  else
    echo "ok   [unit/diag/$name]"
  fi
done

cd "$here/../.." || exit 1
XLC="$xlc" xl test "$@" test/unit || fail=1
exit $fail
