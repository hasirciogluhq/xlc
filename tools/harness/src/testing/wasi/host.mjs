// Runs a WASI preview 1 module in Node: node --no-warnings host.mjs ROOT TMP MODULE.wasm [ARGUMENTS]
// The module sees ROOT as `/` and TMP as `/tmp`. Its arguments are the module path and ARGUMENTS.
// The exit status is that of the module; a trap, or a module Node does not take, is 250.
import { readFileSync } from "node:fs";
import { WASI } from "node:wasi";

const [root, tmp, image, ...rest] = process.argv.slice(2);
const wasi = new WASI({
  version: "preview1",
  returnOnExit: true,
  args: [image, ...rest],
  env: process.env,
  preopens: { "/": root, "/tmp": tmp },
});
try {
  const { instance } = await WebAssembly.instantiate(readFileSync(image), wasi.getImportObject());
  process.exitCode = wasi.start(instance);
} catch (e) {
  console.error(e.stack);
  process.exitCode = 250;
}
