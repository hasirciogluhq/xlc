# Editions

An edition is a named set of source rules, as in Rust: which words are keywords, which forms the
parser takes, which checks sema runs. A rule that would break existing code is added in a new
edition, so code written for an older edition keeps compiling unchanged.

## The editions

The table is src/lang/edition.xl. It lists every edition, oldest first, with what each changes
against the one before. An edition is named `YYYY-qN-nickname`: the year, a
number that grows with each edition of that year (`q1`, `q2`, ...) and a nickname. Inside
the compiler it is its number in the table, from 1, so a later edition is a larger number.

- `2027-q1-merve` (1): the first edition: the language as it was when editions were introduced.

The language has one edition until the stable v1 release. The newest edition is the default.

## Options

- `--edition EDITION`: the edition of every module that no `--edition ROOT=EDITION` names.
  These are the program's own modules, and the modules of a module root without an edition of
  its own.
- `--edition ROOT=EDITION`: the edition of the modules found through the module root ROOT
  (`--module-root ROOT=DIR`). Repeatable; a later one for the same ROOT wins. Any root name of a
  directory counts, so an alias of the stdlib's root gives its files the same edition.
- A name that is no edition is an error.

The `xl` tool passes the edition of each package from its manifest. A program built directly
with xlc gets the newest edition for every module unless it says otherwise.

## Where the edition is read

- Every module has one edition (`Module.edition`, src/session/compilation.xl), found from its
  path (`Compilation.editionOf`): the unit that holds it, else the module root whose directory
  holds it, else `--edition EDITION`.
- The lexer (`Scanner.edition`, `keywordKind`), the parser (`Parser.edition`) and sema
  (`Sema.edition`) read the edition of the module they work on. A rule that an edition adds
  tests `edition >= EDITION_NICKNAME`, so later editions keep it.
- The preprocessor and the macro expander do not depend on the edition.

## What an edition never changes

Modules of different editions are one program. An edition changes only what the frontend and
sema accept. It does not change types, layout, mangling, the calling convention, the HIR or
anything below it. A function or type of a module of one edition is used from a module of any
other edition as it is.

## Units and the incremental build

- A unit records the name of the edition of its modules in its meta section (`edition`,
  docs/units.md). The importer gives them that edition whatever its own `--edition` is, so one
  stdlib unit serves programs of every edition. An `--edition ROOT=EDITION` for the unit's root
  that names another edition refuses the unit.
- The editions are not part of a unit's configuration key. A previous unit (`--previous`) lends
  nothing when its edition differs.
- The incremental build's key includes every edition (`BuildConfig.editionKey`), so an object is
  not reused across a change of edition.

## Adding an edition

- Add its constant, name and row to src/lang/edition.xl, make it `LATEST_EDITION`, and list it
  in `editionName` and `editionList`.
- Gate each rule on `edition >= EDITION_NICKNAME` where the lexer, parser or sema applies it,
  with a diagnostic for the old form that names the edition.
- Add tests that compile the same source under the old and the new edition.
- List the changes in the table above and in the language docs (xlang-docs).
