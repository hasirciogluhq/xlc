// The `imports` and `runs` of xlc --serve and the rows of `complete` that import (docs/serve.md).
import type { E2eCase } from "../check";
import { Client, expect, Program, talk } from "./serve";

const SOURCES = {
  "app/main.xl": `from "./geo" import unused, twice, tested
from "./more" import other

@entry fn main() -> i32 {
    local n = other() + twi
    return n - n
}

#if test
@test fn hidden() { assert(tested() == 1) }
#endif
`,
  "app/geo.xl": `export fn unused() -> i32 { return 0 }
export fn twice() -> i32 { return 2 }
export fn twirl() -> i32 { return 3 }
export fn tested() -> i32 { return 1 }
`,
  "app/more.xl": `export fn other() -> i32 { return 1 }
`,
};

interface Edit {
  line: number;
  column: number;
  endColumn: number;
  text: string;
}

export function serveImportCases(): E2eCase[] {
  return [
    talk("imports", async (env) => {
      const p = await Program.create(env, "serve-imports", SOURCES, []);
      const c = new Client(p);
      const path = p.file("app/main.xl");

      const runs = c.request("runs", { path });
      c.raw(runs.line);
      const found = (await c.answer(runs.id)) as unknown as { runs: { kind: string; name: string }[] };
      expect(found.runs.map((r) => `${r.kind} ${r.name}`).join() === "entry main,test hidden", "runs", found);

      // `tested` is used by a test only and stays.
      const imports = c.request("imports", { path });
      c.raw(imports.line);
      const organized = (await c.answer(imports.id)) as unknown as { edits: Edit[] };
      const text = organized.edits.map((e) => e.text).join();
      expect(text.includes("twice") === false && text.includes("unused") === false && text.includes("tested"), "imports", organized);

      // `twirl` is exported by a module of the program and not imported.
      const complete = c.request("complete", { path, line: 5, column: 28 });
      c.raw(complete.line);
      const rows = (await c.answer(complete.id)) as unknown as { rows: { name: string; edits?: Edit[] }[] };
      const row = rows.rows.find((r) => r.name === "twirl");
      expect(row?.edits?.length === 1 && row.edits[0]!.text === ", twirl", "the row of twirl", rows.rows.filter((r) => r.edits));
      await c.end();
    }),
  ];
}
