// One xlc binary and the command lines the harness gives it.
import { capture, type CapturedResult, run, type SpawnOptions } from "../process";

/** The optimization level the harness builds xlc at: `build`, the self-host chain, `bench self`. */
export const COMPILER_LEVEL = "-O3";

/** The level of the self-host check at -O0: the code of the unoptimized compiler. */
export const DEBUG_LEVEL = "-O0";

export interface CompileOptions {
  /** The flags of the build: stdlib flags, defines, units. */
  flags?: readonly string[];
  out: string;
  cwd?: string;
}

export class Xlc {
  #help?: Promise<string>;

  constructor(readonly path: string) {}

  /** Whether `xlc --help` lists the flag: a compiler of an older tree may lack it. */
  async supports(flag: string): Promise<boolean> {
    this.#help ??= capture([this.path, "--help"], { label: "xlc --help" }).then((r) => r.output);
    return (await this.#help).includes(flag);
  }

  /** The flags of `wanted` this compiler has. */
  async supported(wanted: readonly string[]): Promise<string[]> {
    const has = await Promise.all(wanted.map((f) => this.supports(f)));
    return wanted.filter((_, i) => has[i]);
  }

  /** Builds `file` to `out`, the output to this process. */
  build(file: string, { flags = [], out, cwd }: CompileOptions): Promise<number> {
    return run([this.path, file, ...flags, "-o", out], { cwd }).then((r) => r.code);
  }

  /** The command line that builds `file` to `out`. */
  compileArgv(file: string, { flags = [], out }: CompileOptions): string[] {
    return [this.path, file, ...flags, "-o", out];
  }

  /** Builds `file` to `out`, the output kept. */
  compile(file: string, { flags = [], out, cwd }: CompileOptions, opts: SpawnOptions = {}): Promise<CapturedResult> {
    return capture(this.compileArgv(file, { flags, out }), { cwd, ...opts });
  }

  /** `xlc FILE --check`: front end only, the diagnostics. */
  check(file: string, flags: readonly string[] = [], opts: SpawnOptions = {}): Promise<CapturedResult> {
    return capture([this.path, file, "--check", ...flags], opts);
  }

  /** `xlc FILE --verify`: a line per proof, and a diagnostic for each condition that is not proved. */
  verify(file: string, flags: readonly string[] = [], opts: SpawnOptions = {}): Promise<CapturedResult> {
    return capture([this.path, file, "--verify", ...flags], opts);
  }

  /** `xlc FILE --dump-mir=PASS`: the MIR after a pass. */
  dumpMir(file: string, pass: string, flags: readonly string[] = []): Promise<CapturedResult> {
    return capture([this.path, file, `--dump-mir=${pass}`, ...flags]);
  }

  /** `xlc --emit=unit MODULE`: a module as a unit (docs/units.md). */
  emitUnit(module: string, flags: readonly string[], out: string): Promise<CapturedResult> {
    return capture([this.path, "--emit=unit", module, ...flags, "-o", out], { label: `xlc --emit=unit ${module}` });
  }
}
