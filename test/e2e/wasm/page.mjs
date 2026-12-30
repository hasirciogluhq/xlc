// The page of page.xl, in Node: node page.mjs LIBRARY.wasm ENTRY.wasm
// It uses only what a browser has too. A check that fails throws.
import { deepStrictEqual as same, throws } from "node:assert";
import { readFileSync } from "node:fs";

const [library, entry] = process.argv.slice(2);
const texts = [];
let page;
const env = {
  log: (at, length) => texts.push(new TextDecoder().decode(new Uint8Array(page.memory.buffer, at, length))),
  half: (x) => x / 2,
  tooLarge: () => 258,
  tooSmall: () => 128,
  truth: () => 2,
  wide: (x) => x * 2n,
  later: (pointer, argument) => page.__indirect_function_table.get(pointer)(argument),
};
const module = new WebAssembly.Module(readFileSync(library));
const imports = WebAssembly.Module.imports(module).map((i) => `${i.module}.${i.name}`);
same(imports.sort(), Object.keys(env).map((name) => `env.${name}`).sort());
page = new WebAssembly.Instance(module, { env }).exports;
same(
  Object.keys(page).sort(),
  ["__indirect_function_table", "_initialize", "add", "broken", "byte", "choose", "fromPage", "memory", "ready", "room",
    "scale", "shout", "signed", "throughPage", "twice", "wider"],
);

page._initialize();
same(page.ready(), 5);
same(page.add(2, 40), 42);
same(page.scale(10, 1.5), 7.5);
same(page.wider(2n ** 40n), 2n ** 41n + 1n);
same([page.byte(5), page.byte(256 + 5), page.byte(-1)], [7005, 7005, 7255]);
same([page.signed(0x18000), page.signed(-3)], [-32768, -3]);
same([page.choose(true), page.choose(2), page.choose(0)], [1, 1, 0]);
same(page.fromPage(), 2000 - 128 + 1);

const { written } = new TextEncoder().encodeInto("hello page", new Uint8Array(page.memory.buffer, page.room(), 64));
page.shout(written);
same(texts, ["HELLO PAGE"]);
same(page.throughPage(), 42);
throws(() => page.broken(), WebAssembly.RuntimeError);
same(page.add(1, 1), 2);

const program = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(entry)), {}).exports;
same(Object.keys(program).sort(), ["_start", "memory", "next"]);
same(program._start(), 41);
// The end of the entry is not the end of the module.
same(program.next(), 42);
console.log("page ok");
