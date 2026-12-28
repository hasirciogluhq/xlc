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

- Client and server write JSON (RFC 8259, UTF-8), one object per line, on stdin and stdout. A line ends with
  LF; CR LF is taken too. Empty lines are skipped.
- stdout carries nothing else. What is on stderr is for a person.
- A client MUST ignore a member and an event it does not know.
- Requests are read in their order. A `check`, a `symbol`, a `complete` and `hints` are answered when they are done;
  every other request when it is read, also while one of these runs.
- A `symbol` or `complete` is done before `hints`, each of them before a `check` that waits, and a check before the units
  of the packages. So answers MAY come in another order than their requests: the client goes by the `id`.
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
| `cancel` | `cancels` | The answer to the `check`, `symbol`, `complete` or `hints` with this id is not needed |
| `shutdown` | `id` | Ends the server |

- `id` is a number or a string that is not empty. The answer has it as it was written. `check`, `symbol`,
  `complete`, `hints` and `shutdown` need one. The others MAY have one; without it only a failure is answered. An id SHOULD
  be used once.
- `version` is an integer of the client. The server gives it back and does not compare it.
- `open` on an open file is a `change`. The file need not exist on disk.
- Two spellings of one path are one file (`/p/./a.xl`, and `a.xl` from `/p`). Symbolic links are not followed: a
  client SHOULD name a file the way the module roots do.
- `path` of `check` is a root file, the one a build is given. It need not be open. For a file that is only
  imported, the client checks the program it belongs to. A file checked as a root file is a program of its own.
- `path` of `symbol`, `complete` and `hints` is the file the place is in, which counts as the root file. It need not be open.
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
  typeParameter, macro, attribute, parameter or keyword.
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

Limits:

- Code that `#if` leaves out has no answer.
- In a function that takes an argument pack the pack has no type.
- The code a macro expands to has no answer. A declaration that an attribute generated has a place after the last line
  of its file: the client SHOULD go to the end of the file then.
- A builtin function (`__builtin_*`) is not offered.

## Layouts and values

`layout` is an object with numbers of bytes, for the target of the server. A type, a variable (that of its type) and a
field have one. A generic type has none, a value of `Box<i32>` has. It is absent when there is no size.

- `size`, `align`.
- `padding`: the bytes nothing uses. Of a field, those behind it up to the next field or the end of the type. Of a
  type, all between and behind its fields; what is unused inside of a field is not in it. It is 0 for an enum with
  payloads, where it depends on the variant.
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

## Cancelling

- `open`, `change` and `close` of a file cancel the checks of that root file and the questions about that file that
  are not answered.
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
  when it is bound and of each call. Sizes and values come from src/query/figures.xl.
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
- `symbol` and `complete` do not check: they load the program and lower the one function around the place.
- Nothing of this is on disk: a new process checks the whole program.
- A panic of a worker is raised again on the main thread once all workers have stopped (src/util/parallel.xl
  `guardPanics`) and becomes the answer.

Tests: the `@test` functions of src/serve, src/query, src/session and the `known` files, and the e2e cases
`serve-*`. `serve-random` changes a program at random and compares each answer with that of a new process, and
`serve-random-units` does so with units; XLC_RANDOM_EDITS and XLC_RANDOM_SEED make a longer or another run.
