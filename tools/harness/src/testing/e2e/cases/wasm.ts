// WebAssembly programs of test/e2e/wasm, run by the WASI host of Node.
import { join } from "pathe";
import { bad, type E2eCase, ok, single } from "../check";
import { runProgram } from "../env";
import { WASM_TARGET as TARGET, wasiArgv } from "../../wasi";

/** A module without WASI, for a page. */
const PAGE = "wasm32-unknown-unknown";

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
      const r = await runProgram(wasiArgv(dir, dir, image), { timeoutMs: 60_000 });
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
    const native = join(dir, `language${env.exe}`);
    const image = join(dir, "language.wasm");
    for (const args of [[level, "-o", native], ["--target", TARGET, level, "-o", image]]) {
      const b = await env.build([source, ...args]);
      if (b.code !== 0) return bad(`build ${args.join(" ")}`, b.output);
    }
    const runs = [[native], ...(node ? [wasiArgv(dir, dir, image)] : [])];
    for (const cmd of runs) {
      const r = await runProgram(cmd, { timeoutMs: 60_000 });
      if (r.code !== 0) return bad(`${cmd[0]}: check ${r.code} failed`, r.output);
    }
    return node ? ok() : { kind: "skip", why: "the module is built, not run: no node" };
  });

/** A program only the module can be: it gets `args`, must exit 0 and print `text`. */
const moduleCase = (name: string, level: string, args: string[] = [], text = ""): E2eCase =>
  single(`wasm/${name}${level}`, async (env) => {
    const dir = await env.dir(`wasm-${name}${level}`);
    const image = join(dir, `${name}.wasm`);
    const b = await env.build([env.src("wasm", `${name}.xl`), "--target", TARGET, level, "-o", image]);
    if (b.code !== 0) return bad("build", b.output);
    if (!env.has("node")) return { kind: "skip", why: "built, not run: no node" };
    const r = await runProgram(wasiArgv(dir, dir, image, args), { timeoutMs: 60_000 });
    if (r.code !== 0) return bad(`check ${r.code} failed`, r.output);
    return r.output.includes(text) ? ok() : bad("the text did not arrive", r.output);
  });

/** host.xl: imports, arguments and memory from the host. */
const hostCase = (level: string): E2eCase => moduleCase("host", level, ["ok"], "ok");

/** The forms of nil.xl that must trap. */
const NIL_FORMS = ["read", "write", "field", "index", "copy", "fill", "result", "next", "branch", "method", "virtual", "atomic", "chain", "part"];

const nilCase = (level: string): E2eCase =>
  single(`wasm/nil${level}`, async (env) => {
    const dir = await env.dir(`wasm-nil${level}`);
    const node = env.has("node");
    for (const form of ["works", ...NIL_FORMS]) {
      const image = join(dir, `${form}.wasm`);
      const b = await env.build([env.src("wasm", "nil.xl"), "--target", TARGET, `-Dform="${form}"`, level, "-o", image]);
      if (b.code !== 0) return bad(`build ${form}`, b.output);
      if (!node) continue;
      const r = await runProgram(wasiArgv(dir, dir, image), { timeoutMs: 60_000 });
      const right = form === "works" ? r.code === 0 : r.output.includes("RuntimeError: unreachable");
      if (!right) return bad(`${form}: exit ${r.code}`, r.output);
    }
    return node ? ok() : { kind: "skip", why: "built, not run: no node" };
  });

/** page.xl: a module for a page, which page.mjs plays. */
const pageCase = (level: string): E2eCase =>
  single(`wasm/page${level}`, async (env) => {
    const dir = await env.dir(`wasm-page${level}`);
    const images = ["library", "entry"].map((form) => join(dir, `${form}.wasm`));
    for (const [i, form] of ["library", "entry"].entries()) {
      const b = await env.build([env.src("wasm", "page.xl"), "--target", PAGE, `-Dform="${form}"`, level, "-o", images[i]!]);
      if (b.code !== 0) return bad(`build ${form}`, b.output);
    }
    if (!env.has("node")) return { kind: "skip", why: "built, not run: no node" };
    const r = await runProgram(["node", env.src("wasm", "page.mjs"), ...images], { timeoutMs: 60_000 });
    return r.code === 0 ? ok() : bad("a check of page.mjs failed", r.output);
  });

/** The forms of page.xl that are refused, and a part of the message. */
const PAGE_REFUSED: [string, string][] = [
  ["globals", "error[E0714]"],
  ["taken", "error[E0714]"],
  ["nothing", "error[E0739]"],
  ["arguments", "error[E0755]"],
];

const pageRefusedCase = (): E2eCase =>
  single("wasm/page-refused", async (env) => {
    const dir = await env.dir("wasm-page-refused");
    for (const [form, message] of PAGE_REFUSED) {
      const b = await env.build([env.src("wasm", "page.xl"), "--target", PAGE, `-Dform="${form}"`, "-o", join(dir, "out")]);
      if (b.code === 0) return bad(`${form}: built, want an error`, b.output);
      if (!b.output.includes(message)) return bad(`${form}: another error`, b.output);
    }
    return ok();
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
  moduleCase("try", "-O0"),
  moduleCase("try", "-O3"),
  nilCase("-O0"),
  nilCase("-O3"),
  refusedCase(),
  pageCase("-O0"),
  pageCase("-O3"),
  pageRefusedCase(),
];
