// The process table, read with ps(1).
export interface Proc {
  pid: number;
  pgid: number;
  /** CPU time used so far. */
  cpuMs: number;
  rssKb: number;
  command: string;
}

/** `MM:SS.cc`, `HH:MM:SS` or `D-HH:MM:SS`. */
function cpuTime(t: string): number {
  const [days, rest] = t.includes("-") ? t.split("-") : ["0", t];
  return (Number(days) * 86400 + rest!.split(":").reduce((s, p) => s * 60 + Number(p), 0)) * 1000;
}

export async function processes(): Promise<Proc[]> {
  const p = Bun.spawn(["ps", "-axo", "pid=,pgid=,time=,rss=,command="], { stdout: "pipe", stderr: "ignore", stdin: "ignore" });
  const text = await new Response(p.stdout).text();
  return text.split("\n").flatMap((line) => {
    const m = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(\d+)\s+(.*)$/.exec(line);
    return m ? [{ pid: Number(m[1]), pgid: Number(m[2]), cpuMs: cpuTime(m[3]!), rssKb: Number(m[4]), command: m[5]! }] : [];
  });
}

/** When the process started, "" when there is none. With the pid it names one process for good. */
export function startOf(pid: number): string {
  return Bun.spawnSync(["ps", "-o", "lstart=", "-p", String(pid)], { env: { ...Bun.env, LC_ALL: "C" } }).stdout.toString().trim();
}

export function signalGroup(pgid: number, signal: NodeJS.Signals): boolean {
  try {
    process.kill(-pgid, signal);
    return true;
  } catch {
    return false;
  }
}
