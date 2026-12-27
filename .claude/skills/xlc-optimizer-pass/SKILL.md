---
name: xlc-optimizer-pass
description: The steps for making generated code faster in xlc - find the cause of a slow case, add or change a pass of src/mir/opt or a selector of src/codegen, prove the gain, check and commit. Use when a benchmark case is slow, a pass is added or changed, or a speed regression is looked for.
---

# Work on an optimizer pass

The commands are checks of the MCP server `xlc-quick`; `bun tools/quick/main.ts CHECK` does the same (docs/quick.md).
Load `xl-code-quality` before .xl code is written.

## 1. Find the cause

1. Read the memory notes `code-map-*` of the area, `code-map-weak-spots` and `code-map-missing-opts` first: they list
   proved causes and dead ends.
2. Look at the loop: `asm` with the function, and `dump` with `kind: mir, pass: opt`.
3. Before a pass is written, write the loop by hand in the two or three forms the pass could give, in one scratch
   program, and time them side by side. The form that wins names the cause. An assumed cause has been wrong: vec/reverse
   was slow by its address arithmetic, not by the load that looked guilty.
4. For a regression, time the commits (`bench_quick`, compilers `ref:A`, `ref:B`), then compare the `asm` of the hot
   loop. When the instructions are equal, the cause is the place of the loop in memory, not the last pass.

## 2. Write it

1. State when the change is valid before the code: what may alias, what may trap, what may overflow, which exits exist.
2. Put the test beside the code (`@test fn` with `mirAfter`) and a program case in test/unit that compares results at the
   edges: overlap, zero turns, one turn, the last element.
3. Check that the pass does something to the test: `dump` with `kind: passes`, then the MIR of the function. A passing
   program proves nothing when the pass never ran on it.
4. Break the guard once by hand, for example one element too short, and see the test fail. Put it back.

## 3. Measure

1. `bench_quick` with `programs: [vec, sort10]` after every change of a pass; add the program the change aims at.
   Every slower case is explained or fixed before the commit.
2. `bench_compiler` with `inputs: [self], levels: [-O3], passes: true`: what the pass costs, and how many functions of
   the compiler it changes. A pass that costs much and changes little is narrowed or dropped.
3. A result under load is no result: when the answer says other programs used the CPU, measure again.

## 4. Finish

1. `unit` with patterns while working. Once at the end: `smoke`, `unit` with `all: true` on arm64 and x64, and the macOS
   e2e suite with docker off PATH.
2. Update docs/codegen.md or the document of the area, remove the finished item from docs/plan.md, and write the method,
   the limits, the gain and the traps to a memory note `code-map-NAME`.
3. One commit per change, with its test.
