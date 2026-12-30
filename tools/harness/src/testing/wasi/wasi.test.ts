import { expect, test } from "bun:test";
import { wasiArgv, wasmExclusion } from ".";

test("a program names why it has no wasm32 run", () => {
  expect(wasmExclusion("// a test\n// wasm32: no threads\nfn f() {}\n")).toBe("no threads");
  expect(wasmExclusion("// wasm32 is fine\nlocal s = \"// wasm32: no x\"\n")).toBeUndefined();
});

test("the module and its arguments follow the two directories", () => {
  expect(wasiArgv("/r", "/t", "m.wasm", ["ok"]).slice(3)).toEqual(["/r", "/t", "m.wasm", "ok"]);
});
