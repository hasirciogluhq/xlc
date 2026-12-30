// WebAssembly programs of test/e2e/wasm, run by the WASI host of Node.
import { join } from "pathe";
import { bad, type E2eCase, ok, single } from "../check";
import { runProgram } from "../env";

const TARGET = "wasm32-wasip1";

/** Runs the module argv[1] with the arguments behind it and ends with its exit code. */
const HOST = `
const { WASI } = require("node:wasi");
const wasi = new WASI({ version: "preview1", returnOnExit: true, args: process.argv.slice(1) });
WebAssembly.instantiate(require("node:fs").readFileSync(process.argv[1]), wasi.getImportObject())
  .then(({ instance }) => process.exit(wasi.start(instance)));
`;

/** The `form` of exit.xl and the exit code it ends with. */
const RUNS: [string, number][] = [
  ["zero", 0],
  ["void", 0],
  ["code", 100],
  ["narrow", 200],
];

/** What is refused: the `form`, extra arguments of xlc and a part of the message. */
const REFUSED: [string, string[], string][] = [
  ["arguments", [], "error[E0755]"],
  ["body", [], "error[E0714]"],
  ["zero", ["--emit=obj"], "does not support another `--emit`"],
  ["zero", ["--incremental"], "does not support `--incremental`"],
  ["zero", ["-g"], "does not support `-g`"],
];

const runCase = (level: string): E2eCase =>
  single(`wasm/exit${level}`, async (env) => {
    const dir = await env.dir(`wasm-exit${level}`);
    const node = env.has("node");
    for (const [form, code] of RUNS) {
      const image = join(dir, `${form}.wasm`);
      const b = await env.build([env.src("wasm", "exit.xl"), "--target", TARGET, `-Dform="${form}"`, level, "-o", image]);
      if (b.code !== 0) return bad(`build ${form}`, b.output);
      if (!node) continue;
      const r = await runProgram(["node", "--no-warnings", "-e", HOST, image], { timeoutMs: 60_000 });
      if (r.code !== code) return bad(`${form}: exit ${r.code}, want ${code}`, r.output);
    }
    return node ? ok() : { kind: "skip", why: "built, not run: no node" };
  });

/** language.xl: the native build proves its checks, the module must pass the same ones. */
const languageCase = (level: string): E2eCase =>
  single(`wasm/language${level}`, async (env) => {
    const dir = await env.dir(`wasm-language${level}`);
    const node = env.has("node");
    const source = env.src("wasm", "language.xl");
    const native = join(dir, "language");
    const image = join(dir, "language.wasm");
    for (const args of [[level, "-o", native], ["--target", TARGET, level, "-o", image]]) {
      const b = await env.build([source, ...args]);
      if (b.code !== 0) return bad(`build ${args.join(" ")}`, b.output);
    }
    const runs = [[native], ...(node ? [["node", "--no-warnings", "-e", HOST, image]] : [])];
    for (const cmd of runs) {
      const r = await runProgram(cmd, { timeoutMs: 60_000 });
      if (r.code !== 0) return bad(`${cmd[0]}: check ${r.code} failed`, r.output);
    }
    return node ? ok() : { kind: "skip", why: "the module is built, not run: no node" };
  });

/** host.xl: imports, arguments and memory from the host. */
const hostCase = (level: string): E2eCase =>
  single(`wasm/host${level}`, async (env) => {
    const image = join(await env.dir(`wasm-host${level}`), "host.wasm");
    const b = await env.build([env.src("wasm", "host.xl"), "--target", TARGET, level, "-o", image]);
    if (b.code !== 0) return bad("build", b.output);
    if (!env.has("node")) return { kind: "skip", why: "built, not run: no node" };
    const r = await runProgram(["node", "--no-warnings", "-e", HOST, image, "ok"], { timeoutMs: 60_000 });
    if (r.code !== 0) return bad(`check ${r.code} failed`, r.output);
    return r.output.includes("ok") ? ok() : bad("the text did not arrive", r.output);
  });

const refusedCase = (): E2eCase =>
  single("wasm/refused", async (env) => {
    const dir = await env.dir("wasm-refused");
    for (const [form, flags, message] of REFUSED) {
      const what = [form, ...flags].join(" ");
      const b = await env.build([env.src("wasm", "exit.xl"), "--target", TARGET, `-Dform="${form}"`, ...flags, "-o", join(dir, "out")]);
      if (b.code === 0) return bad(`${what}: built, want an error`, b.output);
      if (!b.output.includes(message)) return bad(`${what}: another error`, b.output);
    }
    return ok();
  });

export const wasmCases = (): E2eCase[] => [
  runCase("-O0"),
  runCase("-O3"),
  languageCase("-O0"),
  languageCase("-O3"),
  hostCase("-O0"),
  hostCase("-O3"),
  refusedCase(),
];
