// The toolchain of one run of the harness: each part is fetched or made once, on first use.
import { Xlc } from "../lib/cmd";
import { fail } from "../lib/errors";
import { exists } from "../lib/fs";
import { hostPath, repo } from "../lib/paths";
import { fetchReleasedXlc } from "./release";
import { stdUnit, type StdUnitConfig } from "./std-unit";
import { fetchStdlib } from "./stdlib";

export class Toolchain {
  #released?: Promise<Xlc>;
  #std?: Promise<string>;
  readonly #units = new Map<string, Promise<string>>();

  /** The released xlc of toolchain.json. HARNESS_XLC replaces it. */
  releasedXlc(): Promise<Xlc> {
    return (this.#released ??= (async () => {
      const env = Bun.env.HARNESS_XLC;
      return new Xlc(env ? hostPath(env) : await fetchReleasedXlc());
    })());
  }

  /** The stdlib import root. HARNESS_STD replaces it. */
  std(): Promise<string> {
    return (this.#std ??= (async () => {
      const env = Bun.env.HARNESS_STD;
      return env ? hostPath(env) : fetchStdlib();
    })());
  }

  /** Both, fetched at once. */
  async setup(): Promise<{ xlc: Xlc; std: string }> {
    const [xlc, std] = await Promise.all([this.releasedXlc(), this.std()]);
    return { xlc, std };
  }

  /** The flags that give a program the stdlib. */
  async stdFlags(): Promise<string[]> {
    return ["-M", `std=${await this.std()}`, "--import", "std", "-DfeatureDefaultAllocator=true"];
  }

  /** The std unit of `xlc` with the defines and extra flags. */
  stdUnit(xlc: Xlc, config: Omit<StdUnitConfig, "std">): Promise<string> {
    const key = [xlc.path, ...config.defines, "|", ...config.extra].join("\n");
    let unit = this.#units.get(key);
    if (!unit) {
      unit = this.std().then((std) => stdUnit(xlc, { std, ...config }));
      this.#units.set(key, unit);
    }
    return unit;
  }

  /** The compiler a test checks: `arg`, else $XLC, else build/xlc. It must exist. */
  async compilerUnderTest(arg?: string): Promise<Xlc> {
    const path = hostPath(arg ?? Bun.env.XLC ?? repo.builtXlc());
    if (!(await exists(path))) fail(`no compiler at ${path} (build it with \`harness build\`)`);
    return new Xlc(path);
  }

  /** The compiler of `--xlc`, else $XLC, else the released xlc. */
  async explicitOrReleased(arg?: string): Promise<Xlc> {
    const given = arg ?? Bun.env.XLC;
    return given ? new Xlc(hostPath(given)) : this.releasedXlc();
  }

  /** The environment every test script gets. */
  async scriptEnv(): Promise<Record<string, string>> {
    return { XLANG_STD: await this.std() };
  }
}

export const toolchain = new Toolchain();
