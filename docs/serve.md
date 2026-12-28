# `xlc --serve`

A process that stays, checks the files an editor has open and answers about the names in them. The client is
the language server, https://github.com/hasirciogluhq/xl-lsp. The code is in src/serve, the answers about names
in src/query.

    xlc --serve [the options of the build]

- One process serves one project. The options are those of the build of the project: `--module-root`,
  `--own-root`, `--unit`, `--import`, `-D`, `-U`, `--edition`, `--target`, `--cpu`, `-O`, `-g`, `--allow`,
  `--deny`, `--shared-cache-dir` and the others that change what a program is. With the same options a
  check and a build use the same units. An option that only concerns the link has no effect.
- There is no INPUT; the root file is named by each request. An INPUT, `--check`, `--verify`, a dump, `--print-cfg`,
  `--emit`, `-o`, `--time-passes`, `--log`, `--diag-log` and `--progress` are refused. The exit status is then 2, and
  1 for a module root or a unit that cannot be used. The reason is on stderr.
- A relative path starts from the current directory of the server. A client SHOULD send absolute paths.

## Lines

A newer `names` of a file cancels the older ones; `typeOf`, `implementations` and `calls` cancel nothing.

- Client and server write JSON (RFC 8259, UTF-8), one object per line, on stdin and stdout. A line ends with
  LF; CR LF is taken too. Empty lines are skipped.
- stdout carries nothing else. What is on stderr is for a person.
- A client MUST ignore a member and an event it does not know.
- Requests are read in their order. `open`, `change`, `close`, `cancel` and `shutdown` are answered when they are
  read, also while another request runs; every other one when it is done.
- A `symbol` or `complete` is done before `hints` and `tokens`, each of them before a `check` that waits, and a check
  before the units of the packages; `outline`, `signature`, `references`, `rename`, `typeOf`, `implementations`,
  `names` and `calls` are done as early as a `symbol`. So answers MAY come in another order than their requests: the
  client goes by the `id`.
- A check that runs stops for them and starts again after them, at most twice. It has one answer all the same.

## Requests

| `request` | Members | Meaning |
| --- | --- | --- |
| `open` | `path`, `version`, `text` | The editor has the file, with this text. The disk does not count for it any more |
| `change` | `path`, `version`, `text` | The whole new text of an open file |
| `close` | `path` | The text on disk counts again |
| `check` | `id`, `path` | The diagnostics of the program with the root file `path` |
| `symbol` | `id`, `path`, `line`, `column` | What the name at the place is: for a hover and a definition |
| `complete` | `id`, `path`, `line`, `column` | The names that can stand at the place |
| `hints` | `id`, `path`, `line`, `endLine` | What the compiler can add to the lines from `line` to `endLine`, both included |
| `references` | `id`, `path`, `line`, `column`, `roots` | The places that name the declaration at the place |
| `rename` | `id`, `path`, `line`, `column`, `roots`, `newName` | The name at the place, or the edits that rename it |
| `typeOf` | `id`, `path`, `line`, `column` | The declarations of the type of what is at the place |
| `implementations` | `id`, `path`, `line`, `column`, `roots` | What implements or overrides the declaration at the place |
| `names` | `id`, `path`, `query`, `roots`, `limit` | The declarations of the program whose name fits `query` |
| `calls` | `id`, `path`, `line`, `column`, `direction`, `roots` | Who calls the function at the place, or what it calls |
| `outline` | `id`, `path` | The declarations of the file, from its parsed text |
| `imports` | `id`, `path` | The edits that organize the imports of the file ("Imports") |
| `runs` | `id`, `path` | The tests, proofs and entry of the file ("Runs") |
| `signature` | `id`, `path`, `line`, `column` | The signatures of the call around the place |
| `tokens` | `id`, `path`, `line`, `endLine` | What the names of the lines are |
| `expand` | `id`, `path`, `line`, `column`, `deep` | What the macro call or attribute at the place becomes |
| `ranges` | `id`, `path`, `places` | The parts of the file around each place |
| `remarks` | `id`, `path`, `line`, `endLine` | What still costs time after `-O3` in the functions of the lines |
| `actions` | `id`, `path`, `line`, `column`, `endLine`, `endColumn` | What can be changed at the place ("Actions"); the end MAY be absent |
| `cancel` | `cancels` | The answer to the request with this id is not needed |
| `shutdown` | `id` | Ends the server |

- `id` is a number or a string that is not empty. The answer has it as it was written. `check`, `symbol`,
  `complete`, `hints`, `references`, `rename`, `typeOf`, `implementations`, `names`, `calls`, `outline`, `signature`,
  `tokens`, `expand`, `ranges`, `remarks`, `actions` and `shutdown` need one. The others MAY have one; without it only a failure is answered. An id SHOULD
  be used once.
- `version` is an integer of the client. The server gives it back and does not compare it.
- `open` on an open file is a `change`. The file need not exist on disk.
- Two spellings of one path are one file (`/p/./a.xl`, and `a.xl` from `/p`). Symbolic links are not followed: a
  client SHOULD name a file the way the module roots do.
- `path` of `check` is a root file, the one a build is given. It need not be open. For a file that is only
  imported, the client checks the program it belongs to. A file checked as a root file is a program of its own.
- `path` of `symbol`, `complete`, `hints`, `references` and `rename` is the file the place is in, which counts as a
  root file. It need not be open.
- `line` and `column` are integers from 1; the column counts bytes of UTF-8, not UTF-16 units as LSP does. A column
  past the end of its line is the end of the line, a line past the last one the end of the text. No place ends the
  server.
- After `shutdown` nothing is read. The end of the input ends the server too; the checks asked for before it
  are still answered. The exit status is 0 for both.

## Answers

- `{"id":ID,"ok":true}`: done; to `open`, `change`, `close`, `cancel` and `shutdown`.
- `{"id":ID,"error":{"code":CODE,"message":TEXT}}`: failed. `id` is null when the request has none.
- To a `check`, one of these. A failed one has `path` and `version` beside `error`, as the others:
  - `{"id":ID,"path":PATH,"version":N,"files":[FILE...]}`: the result.
  - `{"id":ID,"path":PATH,"version":N,"cancelled":true}`: nobody needs it any more.
- To a `symbol` or a `complete`, one of these; a failed one has `path` and `version` as that of a `check`:
  - `{"id":ID,"path":PATH,"version":N,"rows":[ROW...]}`: the result. Without an answer the list is empty; that is
    no error.
  - `{"id":ID,"path":PATH,"version":N,"cancelled":true}`.
- To `hints`: `{"id":ID,"path":PATH,"version":N,"hints":[HINT...]}`, or as a failed or cancelled `symbol`.
  `outline`, `signature` and `tokens` answer the same way with `symbols`, `signatures` and `tokens`; `references`
  and `rename` with `places`, `edits` or `refused` ("References and rename").
- Each `check`, `symbol`, `complete` and `hints` has exactly one answer. Its `version` is that of the file in `path`; the
  answer is about the text of that version.

FILE is `{"path":PATH,"version":N,"diagnostics":[DIAGNOSTIC...]}`.

- `version` is the one whose text was read. A file that is not open has none, also in the answer itself.
- The first FILE is the root file, always. Each other file with a diagnostic follows.
- A PATH that had a diagnostic in the last answer for the same root file and has none now is there with an empty
  list; also when the file has another PATH now, because it was opened or closed.
- So a client keeps one list per root file and PATH, and replaces it by what an answer has. When it closes the
  root file it drops the lists of that root file; the server forgets them too.
- `path` of an open file is spelled as the client opened it, of another file it is the full path.
- DIAGNOSTIC is the object `xlc --check --diag-format json` prints for the same texts: `code`, `severity`,
  `message`, `labels` with `file`, `line`, `column`, `endLine`, `endColumn` and `text`, `notes`, `fix` and others.
  Lines and columns start at 1, columns count bytes. A diagnostic is in the FILE of its first label; one
  without a label is in the root file.
- Warnings in a package are there only while the package has no unit (docs/units.md).

## Symbols and completion

ROW is an object:

- `kind`: module, function, method, struct, class, interface, enum, enumMember, field, variable, constant, type,
  typeParameter, macro, attribute, parameter, keyword or snippet.
- `name`: the name; in `complete`, the name it has at the place.
- `signature`: the declaration on one line, without its attributes and its body. Default values are in it:
  `fn scaled(x: i32, by: i32 = 3) -> i32`.
- `type`: the type of a variable, a field or a parameter when it is known, else "".
- `module`: the key of the module that declares it, "" for the file in `path`.
- `doc`: the `///` lines above the declaration, or the comment after a field.
- `file`, `line`, `column`, `endLine`, `endColumn`: the place of the name in its declaration. `file` is spelled as
  the `path` of FILE. They are absent when it has none, like `len` of a `str`.
- `value`, only in `symbol`: the value of a constant (`const`, `define`) or of a member of an enum without payloads,
  as text. Absent when it is not known or longer than 120 bytes.
- `layout`, only in `symbol`: see "Layouts and values".

`symbol`:

- The place MAY be in the name or right after it.
- There are several rows when the name is overloaded and no call chooses.
- On the NAME of `@NAME`, or of `@derive(NAME)`, it is the attribute function with its comment; an attribute of the
  compiler has a row without a place. On the key of `@NAME(key = 1)` it is the parameter, of the kind `parameter`:
  `level: i64 = 1`.
- On the NAME of `NAME!(...)` it is the `macro` or the `@macro fn`. A name in the arguments is what it would be
  without the call around it. In the input of an `@macro fn` that holds only while the input is xlang code.

`complete`:

- The word at the place is not used to filter the rows; that is the work of the client.
- After `@`: the attribute functions in scope and the attributes of the compiler. In `@derive(...)`: the
  attribute functions.
- In `@NAME(...)`: the parameters that no other argument is for, of the kind `parameter`, with their types and default
  values. The client inserts `name = `. For the value of a `bool` parameter: `true` and `false`.
- In `NAME!(...)`: the parameters of the macro from the place on (`a: expr`, `items: expr...`, `input: str`) beside
  the names in scope, when nothing else is in the argument. The arguments of a macro have no names, so the client
  shows these rows and MUST NOT insert them.
- A `macro` is offered by its name alone; the client adds `!`.
- Code that does not parse gets the best answer there is. In a comment there is none.
- After `EXPR.`, where `EXPR.` is all of its line, there are rows of the kind `snippet` beside the members. Their
  `edits` replace `EXPR.` and what is typed of the name. Each is offered only for a type it compiles with: `if`,
  `else` (`if !EXPR`) and `while` for a `bool`; `switch` with a `default` for an integer, a `str` or an enum; `for`
  for what `for ... in` walks and for an integer (`0..EXPR`); `return` for the result type of the function, when the
  value needs no drop; `print` (`println`, where it is imported) for a number, a `bool` or a `str`; `delete` for a
  name that is a pointer to a struct or a class.
- When at least 2 letters of the name are typed, the exported names that are not in scope are rows too, after the
  others: those of the modules of the program, of the packages and of the stdlib. `module` says from where, and
  `edits` import the name: into the `from` of that module, else a new line. One name of several modules is several
  rows; the stdlib is named by the shortest path that exports it.

Limits:

- Code that `#if` leaves out has no answer.
- In a function that takes an argument pack the pack has no type.
- The code a macro expands to has no answer. A declaration that an attribute generated has a place after the last line
  of its file: the client SHOULD go to the end of the file then.
- A builtin function (`__builtin_*`) is not offered.

## References and rename

`references` answers with `places`, `[{"file","line","column","endLine","endColumn","declaration":BOOL,
"write":BOOL}...]`, sorted by file, line and column. `file` is the full path. The places are those that name the
declaration at the place, not those with the same text: a shadowing local, a field of another type and an overload
that no call chooses are other declarations. A use in a closure, a `case` pattern, an import, a re-export and a
macro argument counts, and so does a name an `as` gives. `write` is set where a variable, constant or field is
assigned, or declared with a value.

- A `virtual` method with its overrides, and an interface method with its `impl`s, are one declaration.
- No place is in code that a function macro or an attribute generates. When a name there comes from a word in the
  argument of the macro call, that word is the place: in `echo!(fn seven() -> i32 { return 7 })` the word `seven`
  declares it.
- `roots` MAY be absent. They are more root files whose programs are searched too; a place several programs have is
  listed once. Without them a file that is only imported has only the places of its own program.
- Modules of the stdlib and of packages are searched only when the declaration is in one.
- Without a declaration at the place the list is empty.

`rename` without `newName` answers with `name`, `file` and the place of the word at the place. With `newName` it
answers with `edits`: the places above with `text`, the bytes to put there. A rename is refused, with `refused` and
the reason, when:

- there is no name the program declares at the place, or it belongs to the stdlib, a package or the compiler;
- `newName` is not one identifier;
- the name stands for several declarations, or the compiler calls it by that name (`init`, `drop`);
- another declaration of `newName` would be visible where the old name is, or `newName` would then name the renamed
  local, or the type of a member has a member `newName`;
- a file that would be edited has syntax errors;
- generated code declares or uses the name and no word of a macro argument gives it, or a string of the function that
  generates code with a use of the name has that name as a word;
- generated code makes another name out of the name, such as `get_name` of a field `name`, and the written text uses
  that one (only parts separated by `_` are seen);
- a place may name the declaration and the compiler cannot say, such as code another system compiles (`#if`) or a
  name in the body of a `macro`.

## The type of a name

`typeOf` answers with `rows`, one ROW for each declared type in the type of what is at the place: through pointers,
slices, arrays, tuples, function pointers and generic arguments. `*Vec<Tok>` has the rows of `Vec` and of `Tok`,
`Option<Tok>` those of `Option` and of `Tok`. A type of the compiler (`i32`, `str`) has none.

- On a name it is the type of the variable, field or parameter; on a callee the type the call gives; on the name of a
  declaration of a type that type; on the name of a function the type it returns; on an enum member its enum.
- Elsewhere it is the type of the innermost expression that holds the place.
- A type parameter of a generic body has no row.

## Implementations

`implementations` answers with `rows`, each place once:

- on an interface, the types that have an `impl` of it;
- on a method of an interface, the methods of those `impl`s with its name; a method the interface gives a body to is
  not there for a type that does not write it;
- on a class, the classes derived from it, directly or not;
- on a `virtual` or `override` method, the overrides in derived classes with the same parameter types;
- on anything else, nothing.

The declaration may be named at any place, such as a call on a value of the interface. `roots` MAY be absent. They are
more root files whose programs are searched too; a root that cannot be read makes the answer `unreadable`.

## Names of a program

`names` answers with `rows` and `more`. The rows are the declarations of the program of `path` and of `roots` whose name
has the letters of `query` in their order, without regard to the case of ASCII letters: functions, methods, types,
globals, constants, macros, fields and enum members. Exact names come first, then names that start with `query`, then
the others; each group is ordered by name, file and line.

- Modules of the stdlib and of packages are not searched; those of an `--own-root` are.
- `query` MAY be "". `limit` MAY be absent and is then 200; `more` says that there are more rows than `limit`.
- A declaration that an attribute generated has no row.

## Calls

`calls` answers with `calls`, a list of `{"row":ROW,"places":[{PLACE}...]}`. The function is the one the name at the
place names; a place that is on no name of a function is that of the function that holds it. `direction` is:

- `in`: each function that calls it, with the places of the calls in that function. `roots` as in `implementations`. A
  virtual or interface method is searched with its family, as `references` does.
- `out`: each function it calls, with the places in the function itself.

The overload that is called counts, not the name. A call inside a closure belongs to the function around it. A
construction `T(args)` or `new T(args)` is a call of the `init` it picks, of the class when it has none. A call through a
function value, an operator, a `for` over a value and a call at module level are not listed.

## Layouts and values

`layout` is an object with numbers of bytes, for the target of the server. A type, a variable (that of its type) and a
field have one. A generic type has none, a value of `Box<i32>` has. It is absent when there is no size.

- `size`, `align`.
- `padding`: the bytes nothing uses. Of a field, those behind it up to the next field or the end of the type. Of a
  type, all between and behind its fields; what is unused inside of a field is not in it. Of an enum with payloads,
  what its largest variant leaves unused.
- `variants`: only of an enum with payloads: `[{"name":TEXT,"size":N,"padding":N}...]`. `size` is the bytes of the
  payload values of the variant, `padding` the bytes of the whole enum it leaves unused (the size of the enum less
  the tag and `size`).
- `offset`: only of a field.
- `repr`: only of a type with fields. `c` for `@repr(c)`, `packed` for `@packed`, else `xl`: xlang places the fields with
  the largest alignment first.
- `otherSize`: only of a struct with the `repr` `c` or `xl`: its size with the other one.

HINT is `{"kind":KIND,"line":N,"column":N,"text":TEXT}`. The text belongs before the byte at `column`. The hints are in
the order of their places. KIND is one of:

- `type`: the type of a local, a loop variable or a name of a pattern that is written without one: `: i32`.
- `parameter`: the name of the parameter a literal is passed for: `by:`. A call whose function is not certain and the
  arguments of a pack have none.
- `value`: the value of a module constant or an enum member that its source does not say: `= 32` behind `1 << 5`. Not
  of an array, a tuple or a struct.
- `layout`: behind the name of a type `size 24, align 8, padding 13`, behind the type of a field
  `offset 0, size 1, padding 7`. `repr` is that of the type, so that a client can show those of `c` only.
- `drop`: the locals and parameters dropped at this place, in the order of their drops: `drop: b, a`. It stands before
  the `}` that ends their block, or before the `return`, `break` or `continue` that leaves it. A local that was moved
  on some of the ways there is followed by ` if not moved`; one that was moved on all of them is not named. A `?`
  that returns has no hint.
- `move`: before a local whose value is moved away here: `move`.

`drop` and `move` come from the drops the lowering makes and from the MIR of the function, so they are what the
program does. A generic function has none, and neither has test code.

## Expand

`expand` answers with `name` (`twice!`, `@route`), the place of the use (`file`, `line`, `column`, `endLine`,
`endColumn`) and `text`, what stands for it: the innermost `NAME!(...)` or `@NAME` that holds the place. A call of a
`macro` or `@macro fn` becomes what it was expanded to, and with `"deep":true` no macro call is left in it, else it
is one step. An attribute function becomes the code it added. `text` is indented by its brackets. Where there is no
use, or it expands to nothing, the answer has none of these members. Test code is expanded as well.

## Ranges

`ranges` takes `places`, a list of `{"line","column"}`, and answers with `ranges`, one list for each place:
`[{"line","column","endLine","endColumn"}...]`, the parts of the file around it (the word, expressions, statements,
blocks, declarations, the whole file), from the smallest, each larger than the one before. It needs the parsed file
only and answers for what was parsed of a file with errors.

## Remarks

`remarks` takes `line` and MAY take `endLine`, and answers with `remarks`,
`[{"kind","file","line","column","endLine","endColumn","text"}...]`: what still costs time in the functions of those
lines after `-O3`, for the target of the server, in the order of their places. `text` is one sentence, with what a
person can do where that is known. A program with errors has none. KIND is one of:

- `call`: a direct call that was not inlined, with the reason of the inliner.
- `indirect`: a call of a function value, a virtual call or a call through an interface.
- `bounds`: an index or slice check that is left.
- `allocation`: a call that reaches the allocation.
- `copy`: more than 64 bytes are copied.
- `drop`: a value dropped in each turn of a loop.

What only leads to a panic or runs while one passes is not told. Code that was inlined is told at the call in the
function itself, its text starting with ``in `NAME`, inlined here:``; several of one kind there say how many. The
request optimizes the whole program as a build of an executable does (a program without `@entry` is not pruned), so
its time is that of a build without code generation: about 2.7 s for xlc itself.

## Outline

`outline` answers with `symbols`, the declarations of the file in `path` in the order of the source. It needs the
parsed file only: nothing is imported and no name is resolved, so it answers while the program has errors.

SYMBOL is `{"name","kind","detail","line","column","endLine","endColumn","nameLine","nameColumn","nameEndColumn",
"children":[SYMBOL...]}`.

- `kind` is one of those of a ROW. `detail` is the declaration on one line up to its body, or that of a field or
  member.
- `line` to `endColumn` cover the whole declaration with its attributes and body; the `name*` members the name.
- `children` are the fields, methods and members, also the variants of an enum with payloads.
- An `impl` block is one symbol of the kind `type`, named by its target type, with its methods.
- Imports, macro calls, and what an expansion makes are not listed. A declaration that does not parse MAY be absent.

## Imports

`imports` answers with `edits`, each a PLACE and `text`. The names that nothing else in the file says go, the test
code and strings included; a clause that loses all of them goes. The `from` lines that follow each other are ordered:
the stdlib, packages, then the program, each by path; comments stay with their line. An `import "x"`, a re-export, a
line under `#if` and a module that registers a function or has an `impl` and is loaded no other way stay. A file with
syntax errors has no edits.

## Runs

`runs` answers with `runs`: `[{"kind","name","line","column","endLine","endColumn"}...]`, the functions of the file
with `@test`, `@proof` or `@entry`, those under `#if test` included. The place is that of the name. It needs the
parsed file only.

## Signature

`signature` answers with `signatures`, `active` and `parameter`, for the innermost call around the place: a
function, a method, `T(args)` and `new T(args)` (the `init`s of the class), a variant of an enum with a payload,
`NAME!(...)` and `@NAME(...)`. The call need not be closed. Outside of a call, and for a callee that names nothing,
`signatures` is empty.

- A signature is `{"label":TEXT,"doc":TEXT,"parameters":[{"start":N,"end":N}...]}`. `label` is the `signature` of a
  ROW; `start` and `end` are byte offsets into it, `end` excluded. `self` is no parameter.
- `active` is the overload that takes the arguments in front of the place, the cheapest one when several do.
- `parameter` is the index of the argument the place is in, or that of the key of a `key = value` argument. A pack
  stays on the last parameter.

## Tokens

`tokens` answers with `tokens`, one `[LINE,COLUMN,LENGTH,KIND,[MODIFIER...]]` for each name of the lines `line` to
`endLine` whose meaning is known, in the order of their places, none overlapping. Keywords, literals and comments are
the work of a grammar. LINE and COLUMN start at 1, COLUMN and LENGTH count bytes.

- KIND: module, function, method, struct, class, interface, enum, enumMember, field, variable, parameter, constant,
  type, typeParameter, macro or attribute.
- MODIFIER: `declaration` where the name is declared, `readonly` for a constant, `stdlib` for what the stdlib
  declares.
- A name whose meaning is not known is left out, and so are the words in the body of a `macro`.

## Actions

`actions` answers with `actions`, `[{"title":TEXT,"kind":KIND,"edits":[{"file","line","column","endLine","endColumn",
"text"}...]}...]`: what can be changed at the place. KIND is `fill`, `rewrite` or `extract`. The request MAY have
`endLine` and `endColumn`, both or none: the two extract actions work on the selection, white space at its ends left
out, the others on its start. The edits of one action do not overlap. They are made to add no diagnostic.

| Title | Where the place is | What the edits do |
| --- | --- | --- |
| Add the missing cases | in a `switch` without `default` | A `case` with an empty body for each variant, member, `true` or `false` that no case takes; a variant is narrowed as the coverage check names it, its payload bound to names |
| Add the missing fields | in a struct literal | Each field that is not named, with a value: a number 0, `false`, `""`, `nil`, `T { }`, the first member or variant of an enum, an empty owner such as `Vec<i32>()` |
| Add the missing methods | in an `impl I for T` | The methods of `I` that are not there, with the types of its arguments, each with a body that compiles |
| Write the type of the local | in a `local` without a type | `: T` behind the name |
| Write the types of the closure parameters | in a closure | `: T` behind each parameter without one |
| Turn `? :` into `if` | in a `return` or `=` whose whole value is `c ? a : b` | The `if` |
| Turn `if` into `? :` | in an `if` whose branches only return, or assign one target | The `? :` |
| Turn the `if` chain into a `switch` | in `if x == A ... else if x == B` | The `switch` on `x` |
| Extract to a local | an expression is selected | `local value = EXPR` in front of its statement, the name free in the file |
| Extract to a function | whole statements of one block are selected | A function behind the current one and its call. A local they change is passed by pointer; the one they declare and that is used later is returned |
| Inline the local | in a `local` with a value | Each use gets the value, in parentheses where needed, and the declaration goes. A number that chooses an overload is written `(5 as i32)` |

Nothing is offered when the result is not certain:

- The file has syntax errors, or belongs to the stdlib.
- A name the edit needs means nothing, or something else, at the place: a type that is not imported, the type of a
  closure, which has no name. "Add the missing methods" imports the types of its headers that a module exports.
- A field without a value, such as one of an interface type, stays out. Methods are added all or none.
- A droppable payload of a switched local is `_`, because a name would take it from the local.
- A method with type parameters, `unsafe`, a lent result, a default value or a pack is not made, and no method of a
  generic `impl`.
- A closure that is an argument of a generic function or of `new` keeps its parameters: written types change what
  such a function infers.
- A condition with `{`, a value on several lines or with `?`, a value that needs drop and a comment that would be
  lost rule out the two `? :` actions; a comment between two branches rules out the `switch`.
- "Extract to a local" keeps order and count: not out of the right side of `&&`, `||` or `? :`, a loop, a closure, a
  target or an `&`, not where what runs before it could be changed by it, not for a value that needs drop or whose
  type comes from what gets it (a literal, a constant), not for a call of a generic function.
- "Extract to a function": no `return`, `break`, `continue`, `?`, `defer`, `delete`, `new`, `unsafe`, `self`,
  `const` or macro call; not in a generic function or one with contracts or attributes beside `test` and `entry`;
  at most one local is returned; a value that needs drop stays outside and is only lent; no arrays.
- "Inline the local": only a number, `bool`, `str`, pointer, enum or function pointer that is only read, from
  literals, constants, functions that choose nothing and locals that are never written; not across a macro call,
  and not a constant where the compiler would fold it into something it reports.

## Fixes

A DIAGNOSTIC of `check` and of `--diag-format json` MAY have `fixes`: `[{"title":TEXT,"edits":[{"file","line",
"column","endLine","endColumn","text"}...]}...]`. The edits of one fix replace the places with `text`; `file` is
spelled as in the labels of the DIAGNOSTIC. A fix is there only where applying it is certain to do what its title
says. `fix` stays the text for a person.

| Code | Fix |
| --- | --- |
| `E0601` | Convert with `as T`, of a signedness mismatch |
| `E0706` | Import an unknown name or type, one fix for each module of the program or of a package or the stdlib that exports it, at most 5 |
| `E0708` | Convert with `as T`, between number types |
| `E0712` | Write `override` for `virtual`, add it, or remove it |
| `E0803` | Add `!` to the macro call |
| `W0777` | Change to the near attribute name, or remove the attribute |
| `W0778` | Remove the statement |

`as` and the removal of a statement are not offered in a generic instance, for a literal, or in a function that has a
macro call.

## Cancelling

- `open`, `change` and `close` of a file cancel the checks of that root file and the questions about that file that
  are not answered.
- A new `signature`, `tokens` or `actions` of a file cancels the older ones.
- A new `check` of a root file cancels the older ones, and so do a new `complete` and a new `hints` in a
  file. A new `symbol`
  cancels nothing, because an editor asks for a hover and a definition at once; the client sends `cancel`.
- A change to another file cancels nothing: the answer names the versions it read, and the client asks again.
- The input is read between two steps of a compilation. There the answer `cancelled` is sent and the work stops:
  within 10 ms for a small program, up to 0.7 s for one as large as xlc on a loaded machine. The answers to the
  other requests wait for the same moment.

## Errors

| `code` | Meaning |
| --- | --- |
| `bad-json` | The line is not one JSON value |
| `bad-request` | A member is missing or has another type |
| `unknown-request` | The server does not know the `request` |
| `not-open` | `change` or `close` of a file that is not open |
| `unreadable` | The file in `path` is neither open nor on disk |
| `panic` | The compiler has a bug; `message` is that of the panic. The server goes on |

An error in a program is a diagnostic, never one of these. A crash that is no panic, such as a stack that is
full, ends the process. The client SHOULD start it again, and SHOULD NOT send the same text at once.

## The packages

- The stdlib and the packages come from their units in the shared root of the cache, as in a build with
  `--incremental` (docs/units.md "Ready units"). `--no-cache` turns that off.
- A unit does not say what the bodies in it do. So an error that needs that, such as E0787 for an object a function
  of the package has deleted, is there only while the package is compiled from its sources.
- A check never waits for a unit. While one is missing the package is compiled from its sources, so the first
  answers are slower.
- `symbol` and `complete` use the units that are there. They start no building of units; only a check does.
- When there is nothing to answer, the server makes the missing units of the last program it checked, one at a
  time. A request that comes stops that; the build of a unit that was stopped starts again from its beginning.
- A unit that was stopped three times may go on for 250 ms after a request has come, and twice as long after each
  further stop, up to 4 s. So a client that never pauses gets its units too. The next unit starts without that time.
- A file whose open text is not the one on disk makes its package a part of the program until both are the same.
  No text of the editor is ever written to disk, neither to a file nor to the cache.
- After a panic while a unit is made, or when a unit cannot be written, that package and those that import it are
  compiled from their sources, until one of their files changes or the server is started again. The other units are
  made. A panic is told as an error without an id.
- `--cache-dir` is taken and not used: a check writes no objects.

Events tell of it. They have no `id`:

- `{"event":"progress","stage":"units","done":N,"total":M,"percent":P,"package":NAME}`: N of M units are there, and the
  one of NAME is made now. M can grow when an edit imports another package.
- The same without `package`: the filling is over. `done` is less than `total` when a unit cannot be made, for
  example because the directory cannot be written.
- `{"event":"progress","stage":"unit","package":NAME,"done":N}`: N pieces of the unit of NAME are made. How many it has
  is not known, so there is no total and no percentage. Sent at most every 50 ms.

## A session

`>` is the client, `<` the server; a line is cut here where it says so.

```
> {"request":"open","path":"/p/main.xl","version":1,"text":"@entry fn main() -> i32 {\n    return zero\n}\n"}
> {"id":1,"request":"check","path":"/p/main.xl"}
< {"id":1,"path":"/p/main.xl","version":1,"files":[{"path":"/p/main.xl","version":1,"diagnostics":[{"code":"E0706","severity":"error",... }]}]}
< {"event":"progress","stage":"units","done":0,"total":1,"percent":0,"package":"std"}
< {"event":"progress","stage":"unit","package":"std","done":412}
> {"request":"change","path":"/p/main.xl","version":2,"text":"@entry fn main() -> i32 {\n    return 0\n}\n"}
> {"id":2,"request":"check","path":"/p/main.xl"}
< {"id":2,"path":"/p/main.xl","version":2,"files":[{"path":"/p/main.xl","version":2,"diagnostics":[]}]}
< {"event":"progress","stage":"units","done":0,"total":1,"percent":0,"package":"std"}
< {"event":"progress","stage":"units","done":1,"total":1,"percent":100}
> {"id":3,"request":"check","path":"/p/main.xl"}
> {"request":"change","path":"/p/main.xl","version":3,"text":"/// Doubles it.\nfn twice(x: i32, times: i32 = 1) -> i32 { return x * 2 }\n\n@entry fn main() -> i32 {\n    local p = 1\n    return tw\n}\n"}
< {"id":3,"path":"/p/main.xl","version":2,"cancelled":true}
> {"id":4,"request":"complete","path":"/p/main.xl","line":6,"column":14}
< {"id":4,"path":"/p/main.xl","version":3,"rows":[{"kind":"variable","name":"p","signature":"p: i32","type":"i32","module":"","doc":"","file":"/p/main.xl","line":5,"column":11,"endLine":5,"endColumn":12},{"kind":"function","name":"twice",... },... ]}
> {"request":"change","path":"/p/main.xl","version":4,"text":"/// Doubles it.\nfn twice(x: i32, times: i32 = 1) -> i32 { return x * 2 }\n\n@entry fn main() -> i32 {\n    local p = 1\n    return twice(p)\n}\n"}
> {"id":5,"request":"symbol","path":"/p/main.xl","line":6,"column":14}
< {"id":5,"path":"/p/main.xl","version":4,"rows":[{"kind":"function","name":"twice","signature":"fn twice(x: i32, times: i32 = 1) -> i32","type":"","module":"","doc":"Doubles it.","file":"/p/main.xl","line":2,"column":4,"endLine":2,"endColumn":9}]}
> {"id":"bye","request":"shutdown"}
< {"id":"bye","ok":true}
```

## How it works

- src/serve/server.xl decides what is done next. It has the open texts, the queue of requests and what was shown.
  It reads and writes lines through a `Channel` and compiles through a `Compiler`, so its tests need neither stdin
  nor a program.
- Everything runs on the main thread and its workers. A second thread reads stdin into a ring of 4 MiB
  (src/serve/stdio.xl). The compilation asks a `Watch` between two steps: after the load, after each
  round of lowering, before each analysis, before each module of a unit. The new lines are read there.
- src/query answers about names. Only the function around the place is lowered: a `Probe` (src/lower/state.xl) is told
  of each statement and expression before it is lowered, and the answer is made there, with the scopes of that moment,
  by the functions that lower a name or a call. The innermost node that holds the place wins. A generic function
  is lowered with its type parameters as opaque types of the same name.
- For `complete` a placeholder name replaces the word at the place. A few endings are tried (closing brackets, an
  empty body) and the one with the fewest syntax errors is used.
- For `hints` each function that meets the lines is lowered so (src/query/hints.xl): the `Probe` tells of each local
  when it is bound and of each call. Sizes and values come from src/query/figures.xl. The same lowering notes each
  move and each way out of a block; the MIR of the functions then says which values are dropped there
  (src/query/drops.xl).
- `actions` finds the syntax around the place in the tree of the file, and lowers the function around it once with
  a `Probe` that gives the types (src/query/actions.xl, which has the table of the actions; each one has its file).
- `expand` lexes the file again and expands the tokens of the call with the macros and the results of function macros
  the parser had (src/query/expand.xl). `ranges` parses the one file (src/query/ranges.xl).
- `remarks` lowers and optimizes the program at `-O3` and reads the MIR of the functions asked about
  (src/query/remarks.xl). The inliner notes why it left a call only for this request (src/mir/opt/notes.xl).
- `outline` parses the one file (src/query/outline.xl). `tokens` gives each word of the lines a slot, fills the
  slots of declarations and written types from the module, and lowers each function of the lines with a `Probe` that
  asks what `symbol` would of each name (src/query/tokens.xl). `signature` finds the open call in the tokens, makes
  the text parse as for `complete`, and asks the same of the callee at the call (src/query/signature.xl).
- The names of attributes and macros and their arguments are found in the tokens (src/query/place.xl), so they
  answer also where nothing parses. When a macro call leaves nothing of the argument with the place, the file is parsed
  again with that argument in place of the call.
- xlc frees little of what a compilation makes. Each check, question and unit runs in a region (src/util/region.xl)
  that is dropped after it, with the table of interned text (src/util/sym.xl). What stays from one to the next is
  kept outside of the region by the `Checker` (src/serve/checker.xl), and only what is whole: a request that is
  stopped or panics leaves it as it was.
- The text and the syntax trees of the source files stay (src/session/kept.xl). A file is known by its path, its
  edition and its text; a file on disk is read again for each request and compared, because its time and its size do
  not say for sure that it is the same. The limit is 512 MiB; above it the files that were not read for the longest
  time go.
- What a check found stays for the next one (src/session/checked.xl), for the last four root files. A module stands
  while its check hash is as before (src/cache/hashes.xl): its own text, and the signatures of what it imports. Its
  declarations are lowered, its bodies are not, and what was reported about it is reported again. The hash does not
  see all: what the analyses know of a function follows from its body (src/analysis/known.xl), and so does what a
  lent `switch` asks (src/lower/lent_known.xl). When one of these is not as the modules that stand need it, the
  whole program is checked, and the answer is that of this check.
- The next check is a whole one also after a report about a generic instance, when a module imports the root, and
  when a unit or the layout history has changed. The root module, and modules that call each other in a circle with
  a changed one, are checked each time. An answer to an error before the analyses changes nothing that is kept.
- `symbol` and `complete` do not check: they load the program and lower the one function around the place. So does
  `typeOf` (src/query/typeof.xl).
- `references` and `rename` load the programs of their root files one after the other, from the sources and with the
  test code (src/query/references.xl). The identifier tokens with the name are the candidates, and each function that
  has some is lowered once, with a `Probe` that asks of each of them what `symbol` would (src/query/occurrences.xl).
  Text only picks the candidates. src/query/family.xl adds overrides and `impl`s, src/query/generated.xl turns a name
  in appended code into the word of the macro argument it comes from, src/query/rename.xl judges the places.
- `implementations`, `names` and `calls` load the programs of their root files one after the other (src/query/lookup.xl),
  from the sources and with the test code, as `references` does; a declaration is known by the place of its name.
  `implementations` and `names` read declarations only. `calls` with `out` lowers the function, with `in` it uses the
  walk of `references`.
- Nothing of this is on disk: a new process checks the whole program.
- A panic of a worker is raised again on the main thread once all workers have stopped (src/util/parallel.xl
  `guardPanics`) and becomes the answer.

Tests: the `@test` functions of src/serve, src/query, src/session and the `known` files, and the e2e cases
`serve-*`. `serve-random` changes a program at random and compares each answer with that of a new process, and
`serve-random-units` does so with units; XLC_RANDOM_EDITS and XLC_RANDOM_SEED make a longer or another run.
