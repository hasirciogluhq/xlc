// The Windows kernel drivers of test/e2e/driver. `driverCases` builds each one for every CPU and reads the image back,
// on any host. `vmCases` loads them in a real Windows, the virtual machine that `zwin` drives or this machine; only
// the command `vm` runs these (docs/windows-driver.md, "Tests").
import { copyFile } from "node:fs/promises";
import { join } from "pathe";
import { mkdirs, move, remove } from "../../../lib/fs";
import type { CapturedResult } from "../../../lib/process";
import { bad, type E2eCase, ok, single, skipCase, type Verdict } from "../check";
import { type E2eEnv, exec } from "../env";

const CPUS = ["x86_64", "aarch64", "i686"] as const;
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

/** How each driver is built: without the optimizer, with it, and with control flow guard. */
const MODES: Record<string, string[]> = { O0: ["-O0"], O3: ["-O3"], guard: ["-O3", "--guard=cf"] };

/** Builds driver `d` into `dir`: its path, or what went wrong. */
async function buildDriver(env: E2eEnv, d: DriverImage, cpu: Cpu, mode: string, dir: string): Promise<string | Verdict> {
  const target = `${cpu}-pc-windows-msvc`;
  const inputs = [env.src("driver", `${d.name}.xl`), env.src("driver", "kernel", "ntoskrnl.def")];
  if (d.c) {
    const obj = join(dir, `${d.name}.obj`);
    const cc = await exec("clang-cl", ["clang-cl", `--target=${target}`, "/c", "/kernel", "/GS", "/O2", ...(mode === "guard" ? ["/guard:cf"] : []), `/Fo${obj}`, "--", env.src("driver", `${d.name}.c`)]);
    if (cc.code !== 0) return bad("clang-cl", cc.output);
    inputs.push(obj);
  }
  const sys = join(dir, `${d.name}.sys`);
  const b = await env.build([...inputs, "--emit=driver", ...MODES[mode]!, "-g", "--target", target, "-o", sys]);
  if (b.code !== 0 || b.output.includes("warning")) return bad(`build ${mode}`, b.output);
  return sys;
}

const EXECUTE = 0x20000000;
const WRITE = 0x80000000;
const DISCARDABLE = 0x02000000;
const NOT_PAGED = 0x08000000;

/** What is wrong with the image, or "". */
async function imageFault(d: DriverImage, sys: string, cpu: Cpu, mode: string): Promise<string> {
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
  // The spin locks and the clock of i686 are in the HAL.
  const dlls = [...imports.matchAll(/^ {2}Name: (\S+)/gm)].map((m) => m[1]!).filter((n) => n !== "hal.dll" || cpu !== "i686");
  if (dlls.join() !== "ntoskrnl.exe") return `imports from ${dlls.join(" ")}`;
  const config = await text(["--coff-load-config"]);
  const count = (name: string): number => Number(new RegExp(`${name}: (\\d+)`).exec(config)?.[1] ?? 0);
  if (count("GuardCFFunctionCount") > 0 !== (mode === "guard")) return "the table of control flow guard is missing, or not expected";
  const cookie = /SecurityCookie: 0x0*[1-9A-F]/.test(config);
  if (mode === "guard" && cookie !== (d.c ?? false)) return "the cookie of the image is missing, or not expected";
  if (cpu === "i686") {
    // No unwind data: the handlers are listed.
    return count("SEHandlerCount") > 0 === (d.catches ?? false) ? "" : "the table of the handlers is missing, or not expected";
  }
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
    for (const mode of Object.keys(MODES)) {
      const sys = await buildDriver(env, d, cpu, mode, dir);
      if (typeof sys !== "string") return sys;
      const fault = await imageFault(d, sys, cpu, mode);
      if (fault) return bad(`${mode}: ${fault}`);
    }
    return ok(" (linked; run: harness vm)");
  });

export const driverCases = (env: E2eEnv): E2eCase[] =>
  env.has("llvm-readobj")
    ? CPUS.flatMap((cpu) => IMAGES.map((d) => (d.c && !env.has("clang-cl") ? skipCase(`${cpu}-pc-windows-msvc/driver/${d.name}`, "no clang-cl") : driverImage(d, cpu))))
    : [skipCase("windows/driver", "no llvm-readobj")];

// The Windows that loads them. Everything it gets is in one folder and every service has one prefix; both go at the end.
const GUEST = "C:/xlcdrv";
const service = (name: string): string => `xlcdrv_${name}`;

interface Machine {
  cpu: Cpu;
  /** Runs a command in it, as the step `step`. */
  run(step: string, ...args: string[]): Promise<CapturedResult>;
  /** Copies a file into the folder `GUEST`. */
  push(file: string): Promise<Verdict | undefined>;
  /** Puts a test signature into each file. */
  sign(env: E2eEnv, files: string[]): Promise<Verdict | undefined>;
}

const zwin = (step: string, ...args: string[]): Promise<CapturedResult> => exec(step, ["zwin", ...args], { timeoutMs: 120_000 });

/** The virtual machine of `zwin`. */
const VIRTUAL: Machine = {
  cpu: "x86_64",
  run: (step, ...args) => zwin(step, "run", ...args),
  async push(file) {
    const r = await zwin("push", "push", file, `${GUEST}/`);
    return r.code === 0 ? undefined : bad("zwin push", r.output);
  },
  async sign(env, files) {
    const { key, crt } = await signer(env);
    for (const file of files) {
      // osslsigncode writes no file over another.
      const plain = `${file}.plain`;
      await move(file, plain);
      const r = await exec("sign", ["osslsigncode", "sign", "-h", "sha256", "-certs", crt, "-key", key, "-in", plain, "-out", file]);
      if (r.code !== 0) return bad("osslsigncode", r.output);
    }
    return undefined;
  },
};

/** Signs the files `$env:FILES`, separated by `;`, with a certificate that exists only meanwhile. */
const SIGN_HERE = `$ErrorActionPreference = 'Stop'
$c = New-SelfSignedCertificate -Type CodeSigningCert -Subject 'CN=xlc driver test' -CertStoreLocation Cert:\\CurrentUser\\My
try {
  foreach ($file in $env:FILES.Split(';')) {
    if (-not (Set-AuthenticodeSignature -FilePath $file -Certificate $c -HashAlgorithm SHA256).SignerCertificate) { throw "$file is not signed" }
  }
}
finally { Remove-Item $c.PSPath }`;

/** This machine: a Windows with test signing on, such as a runner of GitHub. */
const here = (env: E2eEnv): Machine => ({
  cpu: env.winArm ? "aarch64" : "x86_64",
  run: (step, ...args) => exec(step, args, { timeoutMs: 120_000 }),
  async push(file) {
    await mkdirs(GUEST);
    await copyFile(file, `${GUEST}/${file.slice(file.lastIndexOf("/") + 1)}`);
    return undefined;
  },
  // All of them in one PowerShell: on an arm64 runner its start and the key take half a minute.
  async sign(_, files) {
    const r = await exec("sign", ["powershell", "-NoProfile", "-Command", SIGN_HERE], { env: { FILES: files.join(";") }, timeoutMs: 240_000 });
    return r.code === 0 ? undefined : bad("Set-AuthenticodeSignature", r.output);
  },
});

/** Whether the virtual machine is up. It is not started here: it is somebody's machine. */
async function vmAnswers(env: E2eEnv): Promise<boolean> {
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

/** The drivers of every mode, built and signed once for the run: the file by `name/mode`, or what went wrong. */
const signedDrivers = (env: E2eEnv, machine: Machine): Promise<Map<string, string | Verdict>> =>
  env.once("signed drivers", async () => {
    const made = new Map<string, string | Verdict>();
    for (const mode of Object.keys(MODES)) {
      const dir = await env.dir(`vm-drivers-${mode}`);
      for (const d of IMAGES) made.set(`${d.name}/${mode}`, await buildDriver(env, d, machine.cpu, mode, dir));
    }
    const fault = await machine.sign(env, [...made.values()].filter((file) => typeof file === "string"));
    if (fault) for (const name of made.keys()) made.set(name, fault);
    return made;
  });

/** Copies a driver to the machine and registers its service: what went wrong, or nothing. */
async function install(env: E2eEnv, machine: Machine, name: string, mode: string): Promise<Verdict | undefined> {
  const sys = (await signedDrivers(env, machine)).get(`${name}/${mode}`)!;
  if (typeof sys !== "string") return sys;
  const fault = await machine.push(sys);
  if (fault) return fault;
  const made = await machine.run("sc create", "sc", "create", service(name), "type=", "kernel", "start=", "demand", "binPath=", `${GUEST}/${name}.sys`);
  return made.code === 0 ? undefined : bad("sc create", made.output);
}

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
async function loggedLines(machine: Machine): Promise<string[]> {
  const q = await machine.run("read log", "reg", "query", `HKLM\\SYSTEM\\CurrentControlSet\\Services\\${service("logger")}`, "/v", "Log");
  const text = /REG_SZ\s+(.*)/.exec(q.stdout)?.[1] ?? "";
  return text.split("|").map((l) => l.trim()).filter((l) => l !== "").map((l) => l.replace("[xlcdrv] ", ""));
}

async function runLoaded(env: E2eEnv, machine: Machine, run: VmRun, dir: string): Promise<Verdict | undefined> {
  const start = await machine.run("sc start", "sc", "start", service(run.name));
  if (run.fails) return start.output.includes(`FAILED ${run.fails}`) ? undefined : bad(`the load does not fail with ${run.fails}`, start.output);
  if (start.code !== 0) return bad("sc start", start.output);
  let command = run.command;
  if (run.client) {
    const exe = join(dir, `${run.client}.exe`);
    const b = await env.build([env.src("driver", `${run.client}.xl`), "--target", `${machine.cpu}-pc-windows-msvc`, "-o", exe]);
    if (b.code !== 0) return bad("client", b.output);
    const fault = await machine.push(exe);
    if (fault) return fault;
    command = [`${GUEST}/${run.client}.exe`];
  }
  const r = command ? await machine.run("run", ...command) : undefined;
  const stop = await machine.run("sc stop", "sc", "stop", service(run.name));
  if (r && r.code !== 0) return bad(`exit ${r.code}, want 0`, r.output);
  return stop.code === 0 ? undefined : bad("sc stop", stop.output);
}

const vmRun = (machine: Machine, run: VmRun, mode: string): E2eCase =>
  single(`vm/${run.name}/${mode}`, (env) =>
    // One driver at a time: the log is of the whole kernel.
    env.locks.with("vm", async () => {
      const dir = await env.dir(`vm-${run.name}-${mode}`);
      const services = [run.name, "logger"];
      await removeServices(machine, services);
      try {
        for (const name of services) {
          const fault = await install(env, machine, name, mode);
          if (fault) return fault;
        }
        const logger = await machine.run("sc start", "sc", "start", service("logger"));
        if (logger.code !== 0) return bad("the logger does not start", logger.output);
        const fault = await runLoaded(env, machine, run, dir);
        await machine.run("sc stop", "sc", "stop", service("logger"));
        const lines = await loggedLines(machine);
        if (fault) return { ...fault, detail: `${"detail" in fault ? fault.detail : ""}\n${lines.join("\n")}` } as Verdict;
        return lines.join("\n") === run.lines.join("\n") ? ok() : bad("the kernel log", `have:\n${lines.join("\n")}\nwant:\n${run.lines.join("\n")}`);
      } finally {
        await removeServices(machine, services);
        await machine.run("clean", "cmd", "/c", "rmdir", "/s", "/q", GUEST.replaceAll("/", "\\"));
      }
    }),
  );

/** Stops and deletes services; one that is not there is fine. */
async function removeServices(machine: Machine, names: string[]): Promise<void> {
  for (const name of names) {
    await machine.run("clean", "sc", "stop", service(name));
    await machine.run("clean", "sc", "delete", service(name));
  }
}

/** The load tests, for the command `vm`, in the virtual machine or `onThis` machine; one skipped line when it cannot. */
export async function vmCases(env: E2eEnv, onThis: boolean): Promise<E2eCase[]> {
  const all = (machine: Machine): E2eCase[] => RUNS.flatMap((run) => Object.keys(MODES).map((mode) => vmRun(machine, run, mode)));
  if (onThis) {
    if (env.os !== "windows" || !env.has("clang-cl")) return [skipCase("vm", "needs Windows and clang-cl")];
    const boot = (await exec("bcdedit", ["bcdedit"])).output;
    if (!/testsigning\s+Yes/i.test(boot)) return [skipCase("vm", "`bcdedit` does not say that test signing is on")];
    await env.findWinArm();
    return all(here(env));
  }
  if (!env.hasAll("osslsigncode", "openssl", "clang-cl")) return [skipCase("vm", "needs osslsigncode, openssl and clang-cl")];
  if (!(await vmAnswers(env))) return [skipCase("vm", "`zwin status` does not say that the virtual machine answers")];
  return all(VIRTUAL);
}
