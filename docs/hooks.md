# Hooks

tools/hooks is a program in xlang that Claude Code starts around tool calls in this repository. It enforces what a
program can check of CLAUDE.md, so that no agent has to remember it. `.claude/settings.json` registers it:

- `pre`, before Bash, Edit and Write, refuses a call and says what to do instead:
  - the `xl` tool, in this repository;
  - a commit, tag, pull request or comment with a Co-Authored-By trailer, an AI attribution or a bare `@name`;
  - an edit of CHANGELOG.md, .release-please-manifest.json or the value of XLC_VERSION;
  - text that is not ASCII in a Markdown file;
  - a comment tag such as `@grammar` in src.
- `post`, after Edit and Write, parses an edited .xl file of src or tools with the released xlc (`--dump-ast`) and
  reports its syntax errors. Types are not checked: an edit of several files is wrong until the last one is done.

A call that is fine prints nothing, so the hooks cost no context.

The harness runs the program (`run --raw`, docs/harness.md) from its cache: it is built again only when a file of
tools/hooks, the released xlc or the stdlib changes. When it does not build, Claude Code shows the error and the calls go on.

## Layout

- main.xl: the entry; reads the call and writes the answer.
- event.xl: the call from its JSON. shell.xl: the commands of a shell line.
- rules.xl: the rules of `pre`. syntax.xl: the check of `post`.
- hooks.test.ts: starts the hooks as Claude Code does.

## Change a rule

- A rule MUST come from CLAUDE.md or a rule file, and MUST be one that a program decides without a guess. A refusal of a
  correct call costs more than a missed one.
- Each rule MUST have a `@test fn` with a call it refuses and one it lets through.
- The reason MUST say what to do instead.
- Run `bun test tools/hooks`.

One call can be tried by hand:

```
printf '%s' '{"tool_name":"Bash","cwd":"'$PWD'","tool_input":{"command":"xl build"}}' |
  CLAUDE_PROJECT_DIR=$PWD bun tools/harness/main.ts run --raw tools/hooks/main.xl pre
```
