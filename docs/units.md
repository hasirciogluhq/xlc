# Units

A unit is a compiled package in one file. This document describes what xlc does with units today,
and the cache of `--incremental`. With `--incremental` xlc makes the units of the packages itself and
keeps them (see "Ready units"); without it xlc writes and reads only the unit files it is given.

## Commands

- `xlc --emit=unit NAME --module-root NAME=DIR [flags] [-o NAME.xlu]` writes the unit of the
  module root NAME: the module `NAME` and everything it imports below DIR. The flags (`-D`,
  `--target`, `--safety`, ...) must be the ones the programs that read the unit are built with.
- `xlc main.xl --unit NAME=PATH [--module-root NAME=DIR] ...` builds a program that reads the
  modules of NAME from the unit. A module of NAME the unit does not hold is read from DIR when
  `--module-root NAME=DIR` is given too; its relative imports reach the unit's copies, so no
  module is loaded twice. `--unit` may be repeated, one per module root.
- With or without units, one file is one module: a relative import and an import through a module root that
  name the same file give the same module, also when one path is full and the other starts in the current
  directory. Symbolic links are not followed.
- `--previous OLD.xlu` with `--emit=unit`: the object of a module whose fingerprint is the one
  OLD stores is copied from OLD instead of generated, and so is the result of a compile-time
  call whose modules are unchanged (see "Compile-time results") and what the attribute functions
  and function macros generated (see "Expansions"). OLD lends nothing when its compiler,
  target, configuration or root differs. The result is the same file as without `--previous`.
  The instance object is always generated. Measured on macOS arm64: the std unit is written in
  1.6 s instead of 2.1 s when nothing changed.

## Contents

The container is src/unit/format.xl: the magic `XLU1`, a format version, and named sections.
- `meta`: `key=value` lines: `compiler` (the hash of the xlc executable that wrote it), `target`,
  `config` (the build configuration key, the same key the incremental build uses, without the
  editions), `root` (NAME), `edition` (the edition the modules were parsed under,
  docs/editions.md) and `aliases` (other module root names with the same directory, such as the long name of the
  stdlib; a module found through any of them has one key, the longest name, and the importer
  keys it the same way).
- `src:PATH`: the source text of each module, PATH relative to DIR.
- `ast:PATH`: the parsed AST of that module (src/lang/ast/store.xl). An arena of records is
  stored by column, one 32-bit word of the record at a time, as runs of zigzag varints: the word
  itself or its difference from the word before, whichever is shorter for that column. The
  string bytes are copied verbatim. For std v1.6.5 this is 2.6 MB instead of 17.8 MB for the
  raw arenas. The importer reads it instead of lexing and parsing the text, and gives its spans
  the file id of the virtual file. The text stays for the diagnostics that quote it.
- `obj:KEY`: the object of each module with code: its own functions and globals, as the
  incremental build generates them, in the format-neutral form (src/codegen/obj/store.xl); the
  importer writes it in the target's object format.
- `fp:PATH`: the fingerprint of each module, 16 hex digits: the hash the incremental build names
  the module's object by (src/cache/hashes.xl `moduleHashes`). It covers the module's text, the path
  its object holds, the configuration, the compiler, and the signature hashes of what it imports and
  of the modules that register names, so a change to the body of a plain function leaves the
  fingerprints of the importers as they were (see "Fingerprints").
- `obj:<instances>`: the generic instances and drop glue the unit's modules use, and
  `instances`: their symbols, one per line. A unit built while reading other units leaves out
  what their instance objects define.
- `mir:KEY`: the MIR of the functions of each module with code (src/mir/store.xl), and
  `mir:<instances>` that of the drop glue: per body its HIR name and its bytes. A compile-time
  call of the importer runs a function from this MIR instead of lowering it from the
  AST. A body that names a generic instance or a generic type is left out (the importer may not
  have made that instance); such a function is lowered from the AST as before. For std v1.6.5
  the sections hold 1856 bodies in 2.7 MB.
- `inline:KEY`: the optimized MIR of the functions of each module with code that the
  importer's inliner may copy (src/mir/opt/inline.xl `inlineCandidate`): a body with no landing
  pad, `try`, `resume`, `asm` or unwind-pad builtin that costs at most 30 statements and
  terminators or is `@inline`; never a `@noinline` function, a hook, an entry, an init or fini function or a `declare`d one. Unlike
  `mir:KEY`, a body that names a generic instance is kept. The importer copies a body only into
  a function of its root object, and only when it fits the program: every type spelling it names
  has a layout there, every function and global it names is in the program's HIR (the unit's
  functions and globals are, as declarations its objects define), and it builds no interface
  value and no object with a vtable. A generic instance needs no entry: the importer lowers
  every instance it uses from the template and inlines it like its own code. With these
  sections and the inliner's work in `mir:KEY`, the std v1.6.5 unit is 9.8 MB (8.3 MB without).
- `ct`: the results of the compile-time calls the unit build evaluated (see "Compile-time
  results").
- `registered`: the module that registered each role and each name the unit's modules saw, a line
  `role ROLE KEY` or `name NAME KEY`.
- `expand`: what the attribute functions and function macros of the unit generated (see
  "Expansions"). A unit without any has no such section.

A unit whose compiler, target or configuration differs from the compilation is refused with a
message that says which one. The importer reads the file once; its sections are views of those
bytes, not copies. Before the first module of a unit is loaded, the stored ASTs of all its
modules are decoded on several threads (`-j`, src/util/parallel.xl); the loader then
only relabels their spans with the file id it gives each module. The compiler id is the
rapidhash of the compiler's executable, made once per process.

## Fingerprints

Per module, src/cache/hashes.xl computes these hashes:
- deep: the text and the deep hashes of the imports, everything the module depends on;
- signature: the signature text (src/session/signature.xl) and the signature hashes of the
  imports. The signature text is the module text with the bodies of its plain functions cut out:
  top-level functions and methods of structs and classes, none of them generic. The bodies of
  generic functions, of the methods of generic types, interfaces and impls stay (an importer
  instantiates or copies them), and a module that defines or calls a macro keeps its whole text.
  A CRLF line end is written as LF, so a change of the line ends alone keeps the signature;
- object (the fingerprint): the text and the signature hashes of the imports.

The modules of an import cycle depend on each other, so the deep and the signature hash of each hold
those of all of them.

Some of a module counts in modules that do not import it, and salts every object hash: the names it
registers, its impls (a method is looked up in every impl of the program) and its classes with a base. For
the last two this is the outline of the module: the signature text, also without the bodies of the plain
methods of its impls.

A module the interpreter ran for (a compile-time call or an attribute use) takes deep hashes
for both its signature and its object: a `const` it holds may come from any body the call
reached. The root module's object holds the generic instances and drop glue of the program, so
its hash takes in the deep hash of every module.

The object hash also takes in what the object says of the place of its source, `ModuleRow.place`:
- the name of the source file (docs/codegen.md, "Names of source files"), when the object may hold it:
  with the backtrace table (`--backtrace on`) and with contracts (`--contracts check`, whose messages
  name the file). An object names no file but that of its own module; the root's holds the instances
  of all modules, so its hash takes in every name;
- with `-g`, also the path of the source file, as the command line and the imports spell it; in a unit
  also the full path (a program reads them in another directory), so `--previous` then copies nothing
  from a unit built of sources elsewhere;
- in the object cache with `-g`, the current directory, as a part of the configuration.

Without `-g` an object holds no path, and the same sources in two directories, named the same way or
both in full, share it. Deep and signature hashes never hold a path.

So a change to a plain body regenerates the object of its own module (and the root's, or the
unit's instance object), not the objects of the modules that import it; a change to a
declaration regenerates them too. The incremental build (`--incremental`) names its objects by
the same hashes.

## The two roots of the cache

`--incremental` with an executable, a static or a shared library reads and writes two directories:
- `--cache-dir DIR`, the project root: what is made of the program itself (see "Object cache"). Default:
  `.xlc-cache` next to the output.
- `--shared-cache-dir DIR`, the shared root: the units of the stdlib and the packages, for all programs
  (see "Ready units"). Default: `~/Library/Caches/xlc` on macOS, `$XDG_CACHE_HOME/xlc` or `~/.cache/xlc`
  on Linux, `%LOCALAPPDATA%\xlc\cache` on Windows. Without the variable that names the directory the
  packages are compiled as parts of the program.

Without `--incremental` xlc uses and writes no cache. `--no-cache` turns it off whatever else is given.

At `-O2` and `-O3` the result is right, but for its speed it is not the one of a build without the cache:
each module is optimized on its own and only the root module inlines bodies of the packages. A release
SHOULD be built without `--incremental`.

## Ready units

With `--incremental` a program reads its packages from units in the shared root. A missing one is made
first, in the same process (src/unit/ready.xl; the files: src/cache/units.xl). A package is a directory
of `--module-root`; the names of one directory are one package.
- A package is the program's own when `--own-root NAME` names it, or when its directory and that of the
  root file lie in each other. Its modules are compiled one by one, as the program's. A caller SHOULD name
  each root whose files are edited with the program, such as a dependency given by a path: any change
  to a package without that mark makes its whole unit again.
- A package is also compiled with the program when it has no `index.xl`, when its directory lies in that of
  another package, when it imports itself through others, when it imports a package compiled with the
  program, when a module of it lies outside its directory, in a directory whose name starts with `.` or
  behind a link to a directory, and when its unit cannot be built. The last is remembered as
  `<name>-<key>.failed`; the errors are those of the program's build.
- The unit holds what `index.xl` reaches. Another module of the package is compiled with the program, and so
  is a package only such a module imports.
- `--unit NAME=PATH` wins over a ready one.
- `--serve` (docs/serve.md) takes the units that are there and makes the missing ones between its checks. A
  package with a file whose open text differs from the disk is compiled with the program.
- The key of a unit is the hash of the compiler, the target, the configuration, the diagnostics that are
  errors (`--deny`), the names, the directory as given and in full, the editions, the names and texts of
  all `.xl` files below the directory, and of each import that leads out of the package with the key of the
  package it names. So a change to a package gives it and those that import it new units. The path is in
  the key because the objects hold it: two projects share a unit when they name the same directory in
  the same way.
- To find the imports the sources are parsed once; `<name>-<hash of the sources>.needs` keeps the list. A
  build that finds everything ready parses nothing of the packages. The key of std v1.6.6 (236 files)
  takes 5 ms on macOS arm64.
- The unit is `<name>-<key>-<sum>.xlu`. The rules of the object cache hold: a damaged file is made again,
  several processes may use the directory, what no build used for 30 days is deleted.
- A file that changes while its unit is built spoils it: the unit is not kept, and the package is compiled with
  the program.
- The code of a unit calls the functions registered when it was built. A program that registers another
  function for a role or a name of a unit is compiled with its packages, as without units.
- Warnings in a package are not shown when it comes from a unit.
- Messages and backtraces name the files on disk, as without a unit.

Measured on macOS arm64 with std v1.6.6 (2026-12-26, `-O0`, least time):

| Program | Without cache | Empty cache | Packages ready | Nothing changed | One body changed |
| --- | --- | --- | --- | --- | --- |
| Hello world | 80 ms | 503 ms | 63 ms | 63 ms | 58 ms |
| 3 modules and a package | 80 ms | 579 ms | 57 ms | 49 ms | 51 ms |

A large program gains less, as all its modules are still loaded and lowered: xlc itself takes about 0.9 s without
the cache and with nothing changed.

## Object cache

`--incremental` keeps one object per module with code in the project root as `<module>-<fingerprint>-<sum>.o` (`.obj` for Windows).
The sum is the hash of the bytes of the file, 16 hex digits. An object with the module's name and
fingerprint is reused when its bytes have the sum its name says. src/cache owns the files;
src/cli/incremental.xl asks it for each object and generates the missing ones.
- A module of a unit has its object in the unit. For the hashes its text and its signature are the
  hash of the file of the unit, so a module that imports it, and the root, are compiled again when the
  unit changes. The hash of the root also takes in the units the program loads nothing of: the root
  object leaves out the instances they define.
- An executable with no prebuilt input takes the part of the units it reaches as one object,
  `units-<hash>-<sum>.o`. The hash covers the units and the names the program's objects leave
  undefined, read from their symbol tables. Another output takes the objects of the units one by one.
- A file that is cut short, changed or cannot be read is a miss: the object is generated again and
  replaces it. A damaged entry never fails a build.
- Several processes may use one cache directory. Each file is written under a scratch name of its
  own, `<process id>-<time>-<n>.tmp`, and renamed into place, so a name in the cache always holds a
  whole file. When two processes make the same object, both use it, whichever rename came first.
- A build that stops part way (an error in a later module, a killed process) leaves the objects it
  finished, and the next build reuses them. A leftover `*.tmp` is never read and may be deleted
  when no build runs.
- After a build whose objects are all in place, xlc writes the manifest
  `<stem>-<hash of the output path>.objects`: the file names of the objects that build took from
  the cache or put there, one per line. A tool that keeps the cache between builds (the CI action
  in actions/build) deletes the objects that no manifest of its latest builds names. xlc itself
  reads no manifest.
- xlc deletes what no build used for 30 days. The time of a file says when it was last used, to a day:
  a hit on an older one gives it the time of the build. An entry older than 30 days is a miss, and
  it is deleted a day later, so never one that a running build found. A build looks for such files
  at most once a day; the time of the file `swept` says when. Files whose names xlc does not
  write stay.
- Next to the manifest, `<stem>-<hash of the output path>.expansions` keeps what the attribute
  functions and function macros of that build generated (see "Expansions"), after a line with the
  hash of the build configuration and the FNV-1a sum of the entries, 16 hex digits each. A file
  whose line does not match is not used. A program without any has no such file.

## Compile-time results

A unit build records each compile-time call it evaluated with success (src/interp/cache.xl):
the module of the call, the call's expression index and the generic instance it ran in, the
value, and the modules the evaluation used, each with its deep hash. Those are the module of
the call and every module whose function, global or type the interpreter used. The next unit
build of the same root, compiler, target and configuration reads the section `ct` of its
`--previous` unit and takes a recorded value instead of running the call again, while every
module of the entry has the same deep hash. A deep hash covers the configuration, a module's
text and all it imports, so a taken value is the value the call would compute. It does not name
the compiler, so two builds of one compiler source write the same section. A call made while the
attributes of a module are expanded is neither taken nor recorded.

## Expansions

A unit build and a build with `--incremental` keep the source each attribute function and
function macro generated (src/interp/expansions.xl), and the next one takes it instead of
running the function. The key is the deep hash of the function's module, with that of every
module that registers a name, the function, the description or the input, and the arguments. A
failure is not kept. Each build writes only the entries it used, so the result is the same with
and without an earlier build.

## What the program skips

The program parses nothing of the unit (it reads the stored AST) and does not run the checks of
the unit's modules again (the unit build ran them with the same compiler and configuration). It
still collects their declarations and lowers them. It lowers
no body of their functions (a generic instance still gets one, from the template), builds no MIR
for them, runs no flow analysis on them and generates no code for them; their objects come from
the unit. The rest of the program goes into one object (the root's), or with `--incremental` into one
per module; an instance or drop glue
the unit's instance object defines stays out of it. The objects of the unit's loaded modules
are taken (all of them when its instance object is used: the instances may call functions of
modules the program did not load). An executable with no prebuilt input takes only what its
root object reaches of them, merged into one object (src/codegen/obj/reach.xl): the names the
root object leaves undefined are the roots. A static or shared library, or a link with
prebuilt inputs that may call into the units, takes them whole. The objects are scratch files
next to the output, removed after the link.

When two units' instance objects define one symbol, the later unit's instance object is not
used: the program lowers that unit's bodies and makes its instances itself, so no symbol is
defined twice. A unit built with `--unit` for the units it depends on avoids this.

An xlc built with the std unit compiles xlc to the same executable as one built without it.
Measured on macOS arm64 with std v1.6.6 (2026-12-11): a hello world with `--import std` builds in
56 ms, and its executable is 36 KB.
