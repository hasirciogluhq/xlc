---
name: optimizer
description: Rules for changes of the optimizer and the code generator.
paths:
  - "src/mir/opt/**"
  - "src/codegen/**"
---

- The skill `xlc-optimizer-pass` MUST be loaded before a pass or a selector is added or changed for speed.
- The cause of a slow loop MUST be shown by timing hand-written forms of it before a pass is written.
- A test of a pass MUST be shown to reach the pass (`dump` with `kind: passes`) and to fail when its guard is broken.
- After a change of a pass, all cases of vec and sort10 MUST be timed (`bench_quick`, `programs: [vec, sort10]`).
- A new pass MUST have its compile time measured (`bench_compiler`, `passes: true`), and the commit report MUST name it.
