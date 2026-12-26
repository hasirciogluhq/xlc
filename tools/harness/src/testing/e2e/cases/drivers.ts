// The Windows kernel drivers of test/e2e/driver. `driverCases` builds each one for both CPUs and reads the image back,
// on any host. `vmCases` loads them in a real Windows, the virtual machine that `zwin` drives; only the command
// `vm` runs these (docs/windows-driver.md, "Tests").
import { join } from "pathe";
import { mkdirs } from "../../../lib/fs";
import type { CapturedResult } from "../../../lib/process";
import { bad, type E2eCase, ok, single, skipCase, type Verdict } from "../check";
import { type E2eEnv, exec } from "../env";

const CPUS = ["x86_64", "aarch64"] as const;
type Cpu = (typeof CPUS)[number];

/** A driver, and what its image has. `INIT` is in every one: the entry is there. */
interface DriverImage {
  name: string;
  pageable?: boolean;
  /** A `try` of its own: a function with an exception handler. */
  catches?: boolean;
  /** A C object is linked in. */
  c?: boolean;
}

const IMAGES: DriverImage[] = [
  { name: "hello" },
  { name: "device", pageable: true, catches: true },
  { name: "work", pageable: true },
  { name: "fail" },
  { name: "panic", catches: true },
  { name: "mixed", pageable: true, c: true },
  { name: "logger", pageable: true },
];

/** Builds driver `d` into `dir`: its path, or what went wrong. */
async function buildDriver(env: E2eEnv, d: DriverImage, cpu: Cpu, level: string, dir: string): Promise<string | Verdict> {
  const target = `${cpu}-pc-windows-msvc`;
  const inputs = [env.src("driver", `${d.name}.xl`), env.src("driver", "kernel", "ntoskrnl.def")];
  if (d.c) {
    const obj = join(dir, `${d.name}.obj`);
    const cc = await exec("clang-cl", ["clang-cl", `--target=${target}`, "/c", "/kernel", "/GS", "/O2", `/Fo${obj}`, "--", env.src("driver", `${d.name}.c`)]);
    if (cc.code !== 0) return bad("clang-cl", cc.output);
    inputs.push(obj);
  }
  const sys = join(dir, `${d.name}.sys`);
  const b = await env.build([...inputs, "--emit=driver", level, "-g", "--target", target, "-o", sys]);
  if (b.code !== 0 || b.output.includes("warning")) return bad(`build ${level}`, b.output);
  return sys;
}

const EXECUTE = 0x20000000;
const WRITE = 0x80000000;
const DISCARDABLE = 0x02000000;
const NOT_PAGED = 0x08000000;

/** What is wrong with the image, or "". */
async function imageFault(d: DriverImage, sys: string): Promise<string> {
  const text = async (args: string[]) => (await exec("inspect", ["llvm-readobj", ...args, sys])).stdout.replace(/\r/g, "");
  const flags = new Map<string, number>();
  for (const m of (await text(["--sections"])).matchAll(/Name: (\S+) \([\s\S]*?Characteristics \[ \(0x([0-9A-F]+)\)/g)) {
    flags.set(m[1]!, Number.parseInt(m[2]!, 16));
  }
  // Memory that is both writable and executable is refused under HVCI.
  for (const [name, bits] of flags) if ((bits & EXECUTE) !== 0 && (bits & WRITE) !== 0) return `${name} is writable and executable`;
  if (((flags.get("INIT") ?? 0) & DISCARDABLE) === 0) return "INIT is missing, or not discardable";
  if (flags.has("PAGE") !== (d.pageable ?? false)) return `section PAGE: ${flags.has("PAGE") ? "not expected" : "missing"}`;
  if (((flags.get("PAGE") ?? 0) & (DISCARDABLE | NOT_PAGED)) !== 0) return "PAGE is discardable, or not pageable";
  if (((flags.get(".text") ?? 0) & NOT_PAGED) === 0) return ".text is pageable";
  const imports = await text(["--coff-imports"]);
  const dlls = [...imports.matchAll(/^ {2}Name: (\S+)/gm)].map((m) => m[1]);
  if (dlls.join() !== "ntoskrnl.exe") return `imports from ${dlls.join(" ")}`;
  const unwind = await text(["--unwind"]);
  // The kernel looks a function up by binary search.
  const starts = [...unwind.matchAll(/(?:StartAddress|Function): .*?\(?0x([0-9A-F]{6,})/gi)].map((m) => Number.parseInt(m[1]!, 16));
  if (starts.length === 0) return "no unwind data";
  if (starts.some((at, i) => i > 0 && at <= starts[i - 1]!)) return "the function table is not in order";
  if (sys.includes("x86_64") && /ExceptionHandler \(0x1\)/.test(unwind) !== (d.catches ?? false)) return "an exception handler is missing, or not expected";
  return "";
}

const driverImage = (d: DriverImage, cpu: Cpu): E2eCase =>
  single(`${cpu}-pc-windows-msvc/driver/${d.name}`, async (env) => {
    const dir = await env.dir(`driver-${d.name}-${cpu}`);
    for (const level of ["-O0", "-O3"]) {
      const sys = await buildDriver(env, d, cpu, level, dir);
      if (typeof sys !== "string") return sys;
      const fault = await imageFault(d, sys);
      if (fault) return bad(`${level}: ${fault}`);
    }
    return ok(" (linked; run: harness vm)");
  });

export const driverCases = (env: E2eEnv): E2eCase[] =>
  env.has("llvm-readobj")
    ? CPUS.flatMap((cpu) => IMAGES.map((d) => (d.c && !env.has("clang-cl") ? skipCase(`${cpu}-pc-windows-msvc/driver/${d.name}`, "no clang-cl") : driverImage(d, cpu))))
    : [skipCase("windows/driver", "no llvm-readobj")];

// The virtual machine. Everything it gets is in one folder and every service has one prefix; both go at the end.
const GUEST = "C:/xlcdrv";
const service = (name: string): string => `xlcdrv_${name}`;

const zwin = (step: string, ...args: string[]): Promise<CapturedResult> => exec(step, ["zwin", ...args], { timeoutMs: 120_000 });
const guest = (step: string, ...args: string[]): Promise<CapturedResult> => zwin(step, "run", ...args);

/** Whether the virtual machine is up. It is not started here: it is somebody's machine. */
export async function vmAnswers(env: E2eEnv): Promise<boolean> {
  return env.has("zwin") && (await zwin("zwin status", "status")).output.includes(", answers");
}

/** A key and a certificate for this run; Windows takes any signature while test signing is on. */
const signer = (env: E2eEnv): Promise<{ key: string; crt: string }> =>
  env.once("driver signer", async () => {
    const dir = await env.dir("signer");
    const pair = { key: join(dir, "test.key"), crt: join(dir, "test.crt") };
    const made = await exec("openssl", ["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "30", "-subj", "/CN=xlc driver test",
      "-addext", "extendedKeyUsage=codeSigning", "-keyout", pair.key, "-out", pair.crt]);
    if (made.code !== 0) throw new Error(`openssl: ${made.output}`);
    return pair;
  });

/** Builds, signs and copies a driver and registers its service: what went wrong, or nothing. */
async function install(env: E2eEnv, d: DriverImage, level: string, dir: string): Promise<Verdict | undefined> {
  const sys = await buildDriver(env, d, "x86_64", level, dir);
  if (typeof sys !== "string") return sys;
  const { key, crt } = await signer(env);
  // Its own folder: osslsigncode writes no file over another, and the name goes to the guest.
  const out = join(dir, "signed");
  await mkdirs(out);
  const signed = join(out, `${d.name}.sys`);
  const s = await exec("sign", ["osslsigncode", "sign", "-h", "sha256", "-certs", crt, "-key", key, "-in", sys, "-out", signed]);
  if (s.code !== 0) return bad("osslsigncode", s.output);
  const pushed = await zwin("push", "push", signed, `${GUEST}/`);
  if (pushed.code !== 0) return bad("zwin push", pushed.output);
  const made = await guest("sc create", "sc", "create", service(d.name), "type=", "kernel", "start=", "demand", "binPath=", `${GUEST}/${d.name}.sys`);
  return made.code === 0 ? undefined : bad("sc create", made.output);
}

const image = (name: string): DriverImage => IMAGES.find((d) => d.name === name)!;

/** A driver in the virtual machine: what runs in Windows while it is loaded, and the lines it has to print. */
interface VmRun {
  name: string;
  /** The error code of the load; 0 when it has to work. */
  fails?: number;
  /** A program of test/e2e/driver, or a command, run while the driver is loaded. */
  client?: string;
  command?: string[];
  lines: string[];
}

const RUNS: VmRun[] = [
  { name: "hello", lines: ["hello: loaded", "hello: goodbye"] },
  { name: "device", client: "client", lines: ["device: loaded", "device: requests 20014", "device: blocks left 0"] },
  {
    name: "work",
    command: ["ping", "-n", "2", "127.0.0.1"], // a second for the thread and the timer
    lines: ["work: loaded", "work: the build of Windows is known", "work: both ran", "work: the sum is right", "work: INIT is gone", "work: blocks left 0"],
  },
  { name: "fail", fails: 1450, lines: ["fail: blocks 1", "fail: blocks left 0"] },
  { name: "mixed", lines: ["mixed: loaded", "mixed: C is right"] },
];

/** The kernel's debug lines of one run, which logger.xl keeps. */
async function loggedLines(): Promise<string[]> {
  const q = await guest("read log", "reg", "query", `HKLM\\SYSTEM\\CurrentControlSet\\Services\\${service("logger")}`, "/v", "Log");
  const text = /REG_SZ\s+(.*)/.exec(q.stdout)?.[1] ?? "";
  return text.split("|").map((l) => l.trim()).filter((l) => l !== "").map((l) => l.replace("[xlcdrv] ", ""));
}

async function runLoaded(env: E2eEnv, run: VmRun, dir: string): Promise<Verdict | undefined> {
  const start = await guest("sc start", "sc", "start", service(run.name));
  if (run.fails) return start.output.includes(`FAILED ${run.fails}`) ? undefined : bad(`the load does not fail with ${run.fails}`, start.output);
  if (start.code !== 0) return bad("sc start", start.output);
  let command = run.command;
  if (run.client) {
    const exe = join(dir, `${run.client}.exe`);
    const b = await env.build([env.src("driver", `${run.client}.xl`), "--target", "x86_64-pc-windows-msvc", "-o", exe]);
    if (b.code !== 0) return bad("client", b.output);
    await zwin("push", "push", exe, `${GUEST}/`);
    command = [`${GUEST}/${run.client}.exe`];
  }
  const r = command ? await guest("run", ...command) : undefined;
  const stop = await guest("sc stop", "sc", "stop", service(run.name));
  if (r && r.code !== 0) return bad(`exit ${r.code}, want 0`, r.output);
  return stop.code === 0 ? undefined : bad("sc stop", stop.output);
}

const vmRun = (run: VmRun, level: string): E2eCase =>
  single(`vm/${run.name}/${level.slice(1)}`, (env) =>
    // One driver at a time: the log is of the whole kernel.
    env.locks.with("vm", async () => {
      const dir = await env.dir(`vm-${run.name}${level}`);
      const services = [run.name, "logger"];
      await removeServices(services);
      try {
        for (const name of services) {
          const fault = await install(env, image(name), level, dir);
          if (fault) return fault;
        }
        const logger = await guest("sc start", "sc", "start", service("logger"));
        if (logger.code !== 0) return bad("the logger does not start", logger.output);
        const fault = await runLoaded(env, run, dir);
        await guest("sc stop", "sc", "stop", service("logger"));
        const lines = await loggedLines();
        if (fault) return { ...fault, detail: `${"detail" in fault ? fault.detail : ""}\n${lines.join("\n")}` } as Verdict;
        return lines.join("\n") === run.lines.join("\n") ? ok() : bad("the kernel log", `have:\n${lines.join("\n")}\nwant:\n${run.lines.join("\n")}`);
      } finally {
        await removeServices(services);
        await guest("clean", "cmd", "/c", "rmdir", "/s", "/q", GUEST.replaceAll("/", "\\"));
      }
    }),
  );

/** Stops and deletes services; one that is not there is fine. */
async function removeServices(names: string[]): Promise<void> {
  for (const name of names) {
    await guest("clean", "sc", "stop", service(name));
    await guest("clean", "sc", "delete", service(name));
  }
}

/** The load tests, for the command `vm`; one skipped line when no virtual machine answers. */
export async function vmCases(env: E2eEnv): Promise<E2eCase[]> {
  if (!env.hasAll("osslsigncode", "openssl", "clang-cl")) return [skipCase("vm", "needs osslsigncode, openssl and clang-cl")];
  if (!(await vmAnswers(env))) return [skipCase("vm", "`zwin status` does not say that the virtual machine answers")];
  return RUNS.flatMap((run) => ["-O0", "-O3"].map((level) => vmRun(run, level)));
}
