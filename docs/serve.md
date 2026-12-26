# `xlc --serve`

A process that stays and checks the files an editor has open. The client is the language server,
https://github.com/hasirciogluhq/xl-lsp. The code is in src/serve.

    xlc --serve [the options of the build]

- One process serves one project. The options are those of the build of the project: `--module-root`,
  `--own-root`, `--unit`, `--import`, `-D`, `-U`, `--edition`, `--target`, `--cpu`, `-O`, `-g`, `--allow`,
  `--deny`, `--shared-cache-dir` and the others that change what a program is. With the same options a
  check and a build use the same units. An option that only concerns the link has no effect.
- There is no INPUT; the root file is named by each `check`. An INPUT, `--check`, `--verify`, `--query`,
  `--overlay`, a dump, `--print-cfg`, `--emit`, `-o`, `--time-passes`, `--log`, `--diag-log` and `--progress`
  are refused. The exit status is then 2, and 1 for a module root or a unit that cannot be used. The reason is
  on stderr.
- A relative path starts from the current directory of the server. A client SHOULD send absolute paths.

## Lines

- Client and server write JSON (RFC 8259, UTF-8), one object per line, on stdin and stdout. A line ends with
  LF; CR LF is taken too. Empty lines are skipped.
- stdout carries nothing else. What is on stderr is for a person.
- A client MUST ignore a member and an event it does not know.
- Requests are taken in their order. A `check` is answered when it is done; every other request when it is read,
  also while a check runs.

## Requests

| `request` | Members | Meaning |
| --- | --- | --- |
| `open` | `path`, `version`, `text` | The editor has the file, with this text. The disk does not count for it any more |
| `change` | `path`, `version`, `text` | The whole new text of an open file |
| `close` | `path` | The text on disk counts again |
| `check` | `id`, `path` | The diagnostics of the program with the root file `path` |
| `cancel` | `cancels` | The answer to the check with this id is not needed |
| `shutdown` | `id` | Ends the server |

- `id` is a number or a string that is not empty. The answer has it as it was written. `check` and `shutdown` need
  one. The others MAY have one; without it only a failure is answered. An id SHOULD be used once.
- `version` is an integer of the client. The server gives it back and does not compare it.
- `open` on an open file is a `change`. The file need not exist on disk.
- Two spellings of one path are one file (`/p/./a.xl`, and `a.xl` from `/p`). Symbolic links are not followed: a
  client SHOULD name a file the way the module roots do.
- `path` of `check` is a root file, the one a build is given. It need not be open. For a file that is only
  imported, the client checks the program it belongs to. A file checked as a root file is a program of its own.
- After `shutdown` nothing is read. The end of the input ends the server too; the checks asked for before it
  are still answered. The exit status is 0 for both.

## Answers

- `{"id":ID,"ok":true}`: done; to `open`, `change`, `close`, `cancel` and `shutdown`.
- `{"id":ID,"error":{"code":CODE,"message":TEXT}}`: failed. `id` is null when the request has none.
- To a `check`, one of these. A failed one has `path` and `version` beside `error`, as the others:
  - `{"id":ID,"path":PATH,"version":N,"files":[FILE...]}`: the result.
  - `{"id":ID,"path":PATH,"version":N,"cancelled":true}`: nobody needs it any more.
- Each `check` has exactly one answer.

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

## Cancelling

- `open`, `change` and `close` of a file cancel the checks of that root file that are not answered.
- A new `check` of a root file cancels the older ones.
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
| `unreadable` | The root file of a `check` is neither open nor on disk |
| `panic` | The compiler has a bug; `message` is that of the panic. The server goes on |

An error in a program is a diagnostic, never one of these. A crash that is no panic, such as a stack that is
full, ends the process. The client SHOULD start it again, and SHOULD NOT send the same text at once.

## The packages

- The stdlib and the packages come from their units in the shared root of the cache, as in a build with
  `--incremental` (docs/units.md "Ready units"). `--no-cache` turns that off.
- A check never waits for a unit. While one is missing the package is compiled from its sources, so the first
  answers are slower.
- When there is nothing to answer, the server makes the missing units of the last program it checked, one at a
  time. A check that comes stops that; the build of a unit that was stopped starts again from its beginning.
- A file whose open text is not the one on disk makes its package a part of the program until both are the same.
  No text of the editor is ever written to disk, neither to a file nor to the cache.
- After a panic while a unit is made, or when a unit cannot be written, no unit is made any more until the
  server is started again. The checks go on without it.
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
> {"request":"change","path":"/p/main.xl","version":3,"text":"@entry fn main() -> i32 {\n    return 1\n}\n"}
< {"id":3,"path":"/p/main.xl","version":2,"cancelled":true}
> {"id":"bye","request":"shutdown"}
< {"id":"bye","ok":true}
```

## How it works

- src/serve/server.xl decides what is done next. It has the open texts, the queue of checks and what was shown.
  It reads and writes lines through a `Channel` and compiles through a `Compiler`, so its tests need neither stdin
  nor a program.
- Everything runs on the main thread and its workers. A second thread reads stdin into a ring of 4 MiB
  (src/serve/stdio.xl). The compilation asks a `Watch` between two steps: after the load, after each
  round of lowering, before each analysis, before each module of a unit. The new lines are read there.
- xlc frees little of what a compilation makes. Each check, and each unit, runs in a region (src/util/region.xl)
  that is dropped after it, with the table of interned text (src/util/sym.xl).
- A panic of a worker is raised again on the main thread once all workers have stopped (src/util/parallel.xl
  `guardPanics`) and becomes the answer.

Tests: the `@test` functions of src/serve, and the e2e cases `serve-*`.
