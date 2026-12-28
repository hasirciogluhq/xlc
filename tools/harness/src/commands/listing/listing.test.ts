import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { join } from "pathe";
import { repo } from "../../lib/paths";
import { fill, findAssembler, type Machine } from "./listing";

for (const machine of ["x64", "arm64"] satisfies Machine[]) {
  test.skipIf(!findAssembler())(`the bytes of ${machine} are those of its instructions`, async () => {
    const text = await readFile(join(repo.root, `src/link/crt/${machine}.xl`), "utf8");
    expect(await fill(text, machine)).toBe(text);
  });
}

test.skipIf(!findAssembler())("a relocation stands for its bytes, a local label for a distance", async () => {
  const text = "member a\ntext\nf:\n; 1:\n; call g\n; jmp 1b";
  expect((await fill(text, "x64")).split("\n").map((l) => l.replace(/ +/g, " "))).toEqual(["member a", "text", "f:", "; 1:", "e8 rel:g ; call g", "eb f9 ; jmp 1b"]);
});
