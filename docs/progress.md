# Progress

`--progress MODE` reports the work of a run on stderr while it is done. The code is
src/util/progress.xl.

- `none` (default): only diagnostics and errors are printed.
- `text`: for a person who runs xlc. One line per module root and per stage, then the result. On
  a terminal the count of the running stage is written over in place.
- `json`: for a tool, such as `xl build`. Every line is one JSON object, an event.

Nothing but stderr depends on the mode. The files xlc writes are the same in all three.

## Events

The field `event` names the kind. A reader MUST ignore a kind and a field it does not know.

- `start`: `version` of the compiler, `root`: the program root, as given on the command line.
- `package`: `name`: the module root (`-M NAME=DIR`, `--unit NAME=PATH`) whose first module is
  about to be loaded. Once per root, in load order. A root the program does not use has none.
- `stage`: `name`: the stage starts. The stages are those of `--time-passes`: load, sema, hir,
  mir, analysis, opt, codegen, link, verify with `--verify`, and with `--incremental` first units: the
  units of the packages are looked for, and missing ones are made (docs/units.md "Ready units").
  A program that cannot use them is loaded a second time, so `load` MAY come twice.
- `progress`: `stage`, `done`, `total`: how far the running stage is, at most every 50 ms.
- `stage-end`: `name`, `done`, `ms`: the stage is over. `done` is 0 for a stage that does not
  count.
- `diagnostic`: the fields of `--diag-format json`, and `rendered`: the text xlc prints without
  `--progress=json`, colored as `--color` says. stderr is a pipe for xlc then, so a tool that
  wants colors MUST pass `--color=always`.
- `error`: `message` and `rendered`: an error without a code, such as a file that cannot be read.
- `finish`: `ok`, `errors`, `warnings`, `ms`: the run is over. It is the last event. A command
  line xlc refuses has none; the exit status tells.

What the stages count:

- units: the work on all missing units, in the pieces of the stages below. 0 when none is missing.
- load: modules.
- hir: modules, then the generic instances and methods they ask for. An instance can ask for
  more, so `total` grows while the stage runs.
- opt: function bodies, once for each run of the passes over them.
- codegen: modules, with `--incremental` only.

A line that does not start with `{` is text for the user and MUST be passed on as it is: the
report of `--time-passes`, or a message of a code generator.

    {"event":"start","version":"1.0.0-rc.21","root":"main.xl"}
    {"event":"stage","name":"load"}
    {"event":"package","name":"std"}
    {"event":"progress","stage":"load","done":120,"total":261}
    {"event":"stage-end","name":"load","done":261,"ms":40.371}
    {"event":"finish","ok":true,"errors":0,"warnings":0,"ms":165.097}

## Threads

A worker only adds to the counter of the stage. The thread that started the workers prints, so a
line is never cut by another one.
