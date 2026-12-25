# Editor queries

How an editor asks the compiler about a place in a source file. The caller is the language server,
https://github.com/hasirciogluhq/xl-lsp. The code is in src/query.

    xlc --query symbol --at LINE:COLUMN [--overlay PATH=FILE] INPUT.xl [the options of the build]
    xlc --query complete --at LINE:COLUMN [--overlay PATH=FILE] INPUT.xl [the options of the build]

- The place is in INPUT. LINE and COLUMN start at 1; the column counts bytes.
- `symbol` prints what the word at the place names. The place MAY be right after the word. There are
  several rows when the name is overloaded and no call chooses.
- `complete` prints the names that can stand at the place, one row per name. The word that is there
  is not used to filter them; that is the caller's work.
- `--overlay PATH=FILE` reads FILE wherever the program names PATH: the unsaved text of an editor.
  FILE `-` is stdin. PATH need not exist. The option works without `--query` too.
- Nothing is built and no diagnostic is reported. The exit code is 0 when there is no answer, and 1
  when INPUT cannot be read.

## The rows

Each row is a JSON object on a line of stdout.

- `kind`: module, function, method, struct, class, interface, enum, enumMember, field, variable,
  constant, type, typeParameter, macro or keyword.
- `name`: the name; in `complete`, the name it has at the place.
- `signature`: the declaration on one line, without its body.
- `type`: the type of a variable or field when it is known, else "".
- `module`: the key of the module that declares it.
- `doc`: the `///` lines above the declaration, or the comment after a field.
- `file`, `line`, `column`, `endLine`, `endColumn`: the place of the name in its declaration. They
  are absent when it has none, like `len` of a `str`.

## How it works

- The program is loaded as in a build. Only the function around the place is lowered.
- A `Probe` (src/lower/state.xl) is told of each statement and expression before it is lowered. The
  answer is made there, with the scopes of that moment, by the same functions that lower a name or a
  call. The innermost node that holds the place wins.
- A generic function is lowered with its type parameters as opaque types of the same name.
- For `complete` a placeholder name replaces the word at the place. The code around it is often
  unfinished, so a few endings are tried (closing brackets, an empty body) and the one with the
  fewest syntax errors is used.

## Limits

- Code that `#if` leaves out has no answer.
- In a function that takes an argument pack the pack has no type.
- A macro call is answered with the macro. The code of its expansion has no answer.
- A builtin function (`__builtin_*`) is not offered.
