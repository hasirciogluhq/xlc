# Quick checks

tools/quick runs small, fast checks of the compiler while it is worked on. Agents use it through
the MCP server `xlc-quick` (tools/mcp); people and scripts use the same checks from the command
line. It builds with the harness (docs/harness.md) and holds no compiler logic.

```
bun tools/quick/main.ts help            # the checks
bun tools/quick/main.ts help run        # the options of one
bun tools/quick/main.ts run FILE.xl --targets macos-arm64,windows-x64 --levels -O0,-O3
bun tools/quick/main.ts unit shifts --cpu arm64,x64
bun tools/quick/main.ts smoke --detach  # then: jobs, status ID, log ID, wait ID, stop ID
```

## Layout

- tools/quick/src/actions: the checks. Each has one declaration (name, text, schema, work); the
  CLI and the MCP server are made from it. A new check is a new entry of actions/index.ts.
- tools/quick/src/worker.ts, job.ts, lock.ts: jobs, below.
- tools/quick/programs: the mini program (mini.xl) with its Rust, Go, C, C++ and Python twins,
  and hello.xl.
- tools/quick/quick.test.ts: tests of the jobs: `bun test tools/quick`, on a Mac.
- tools/mcp/main.ts: the MCP server. It only passes calls on. `.mcp.json` registers it for the
  project.
- .mcp/ (ignored by git): logs/JOB holds the record (job.json), the output (output.log) and the
  stacks of a hang; build/ holds the compilers and the scratch folders. `clean` empties it.

## Checks

- `build`: a compiler. The others build what they need; an unchanged tree is not built again.
- `run`: a program in every combination of compilers, targets and levels; all must exit and print
  the same. The main check.
- `check`: the diagnostics. `dump`: AST, HIR, MIR, layout, and with `--kind calls` the calls each
  function still makes and the size of its MIR. `--kind passes` counts the functions each optimizer
  pass changed, which shows a pass that does nothing. `asm`: the machine code of functions and
  their instruction counts, for one compiler or several side by side.
- `cross`: objects for every target; two compilers must write the same bytes.
- `determinism`: many builds with different thread counts; all must be the same bytes.
- `unit`, `e2e`, `native`, `selfhost`: the harness's suites; `unit` and `e2e` by pattern. `unit --suites source`
  runs every `@test fn` of src and nothing else.
- `prove`: the `@proof` functions and `ensures` clauses (docs/verification.md) of files and the modules they
  import, or of a program as text; a failure comes with its counterexample. Without either it takes the
  changed files of src that hold a proof. `--all` proves all of src.
- `smoke`: a little of all of these, before a commit and not after a small edit; each step says how long
  it took. `--steps levels,unit,e2e` chooses; `unit` is the whole suite, `e2e` takes `--patterns`.
- `bench_quick`: the mini program, the compilers taking turns. `bench_quick vec sort10` times every
  case of those programs of bench/cmp instead, in CPU time, in under a minute. A case counts as
  faster or slower when its best and its median time both moved by more than 5 percent; a program
  with such a case is measured a second time, and both rounds together decide.
- `bench_compiler`: how fast compilers compile (`--inputs hello,mini,self`, `--jobs 1`) and how
  large they are. `--passes` adds the time of each phase and optimizer pass and the number of
  functions it changed: `bench_compiler --inputs self --levels -O3 --passes`.
- `bench_langs`: where xl stands against Rust, Go, C, C++ and Python, by category, in about ten
  seconds. It measures the mini program; `--full` measures all of bench/cmp and takes minutes.
  Patterns choose categories (`bench_langs hashmap,vec`). It records nothing.
- `bench_full`: all of bench/cmp against the five other languages. `bench_full rc.18` records the release by the
  rules of docs/bench.md and compares it with the release recorded before it, when that record still
  fits. `--old rc.17` names the other side and measures it when it has no record; two releases that both need it are measured in turns. `bench_full
  current` compares the tree with the last release and writes only to .mcp/logs. With patterns it is
  a trial and writes nothing under bench/ either.
- `doctor`, `clean`: the state of the machine and of .mcp. With less than 1 GB of disk free, only
  `doctor`, `clean` and `usage` start; `clean --builds` frees the kept compilers.
- `usage`: runs, failures and times of the past jobs per check, and their common errors (`--days 7`).

A compiler is named `current` (the tree now), `released` (the pin), `rc.N`, `ref:GITREF` or a path.
`@2` after `current` or `ref:X` builds it once more by itself.

macOS x64 runs under Rosetta, Windows x64 and x86 with `kr`. The other targets are only built.
Docker is never used.

Every bench but `bench_compiler`, which takes `--levels`, builds the programs of every language in
one mode: `--mode release` (the default), `o2` or `debug` (docs/bench.md). The compilers under test
are release builds themselves. Every bench names what it measured: the release, or the branch, the
commit and the local changes of src that are not committed. It writes results.md and results.json to the log folder of its job, .mcp/logs/JOB; `--out
DIR` names another folder. `bench_full` of a release keeps its records in bench/history, or in the
folder of `--out`, and looks there for the older ones.

Every bench runs one program at a time. Builds may run beside each other, but never on all cores,
and no build runs during a measurement. The twins of the mini program are kept in .mcp/build until
their source or their compiler changes.

## Jobs

Every check is a job in a process of its own, which lives on when the client or the MCP server
ends. A tool call waits `wait_s` seconds and then answers with the state; `job_status`, `job_log`,
`job_stop` and `job_list` go on from there.

- One heavy step (a build, a suite, a measurement) runs at a time, over all clients. The others are
  `queued`. The lock is a file lock of the kernel, so it ends with its holder.
- A compiler is built in a folder of its own and moved in whole. When src changes during the build,
  it is built again.
- A program that neither prints nor uses the CPU for `idle_s` is `stuck`; one over `timeout_s` with
  the CPU busy is an endless loop, or too slow. Both are ended, with the stacks of their threads in
  the answer (macOS). A Windows program that starts Wine's debugger has crashed.
- A job whose process is gone without a result is `lost`; `job_stop` ends what it left running.
