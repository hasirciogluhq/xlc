// The command line: `quick CHECK [VALUE...] [--name value]...`, made from the schemas.
import { statSync } from "node:fs";
import { z } from "zod";
import { type Action, actions } from "./actions";
import { ended, type Job, listJobs, outputFile, readJob, readOutput, startJob, stopJob, waitJob } from "./job";
import { report } from "./report";

interface Prop {
  type?: string;
  items?: { type?: string };
  description?: string;
  default?: unknown;
  enum?: unknown[];
}

const schemaOf = (a: Action) => z.toJSONSchema(z.object(a.schema), { io: "input" }) as { properties?: Record<string, Prop>; required?: string[] };

const convert = (type: string | undefined, v: string): unknown => (type === "number" || type === "integer" ? Number(v) : type === "boolean" ? v !== "false" : v);

/** The arguments of a check. A list takes values with commas or the option again. */
function parse(a: Action, words: string[]): Record<string, unknown> {
  const props = schemaOf(a).properties ?? {};
  const out: Record<string, unknown> = {};
  const put = (name: string, value: string) => {
    const p = props[name]!;
    if (p.type === "array") out[name] = [...((out[name] as unknown[]) ?? []), ...value.split(",").map((v) => convert(p.items?.type, v))];
    else out[name] = convert(p.type, value);
  };
  for (let i = 0; i < words.length; i++) {
    const m = /^--([a-z][\w-]*)(?:=(.*))?$/s.exec(words[i]!);
    if (!m) {
      if (!a.positional) throw new Error(`${a.name} takes no value ${words[i]}`);
      put(a.positional, words[i]!);
      continue;
    }
    const name = m[1]!.replaceAll("-", "_");
    if (!props[name]) throw new Error(`${a.name} has no option --${m[1]}`);
    if (m[2] !== undefined) put(name, m[2]);
    else if (props[name].type === "boolean") out[name] = true;
    else if (i + 1 < words.length) put(name, words[++i]!);
    else throw new Error(`--${m[1]} needs a value`);
  }
  return out;
}

function help(a?: Action): string {
  if (!a) {
    const w = Math.max(...actions.map((x) => x.name.length));
    return [
      "Usage: bun tools/quick/main.ts CHECK [VALUE...] [--option VALUE]... [--detach]",
      "       bun tools/quick/main.ts help CHECK",
      "       bun tools/quick/main.ts jobs | status ID | log ID | wait ID | stop ID",
      "",
      ...actions.map((x) => `  ${x.name.padEnd(w)}  ${x.summary.split(/(?<=[.:;]) /)[0]}`),
    ].join("\n");
  }
  const s = schemaOf(a);
  const lines = Object.entries(s.properties ?? {}).map(([n, p]) => {
    const extra = [p.description, p.enum && `one of ${p.enum.join(", ")}`, p.default !== undefined && `default ${JSON.stringify(p.default)}`, s.required?.includes(n) && "required"];
    return `  --${n.replaceAll("_", "-")}${n === a.positional ? " (or without a name)" : ""}  ${extra.filter(Boolean).join("; ")}`;
  });
  return [`${a.name}: ${a.summary}`, "", ...lines].join("\n");
}

/** Prints the output of a job as it comes, until it ends. */
async function follow(id: string): Promise<Job> {
  let at = 0;
  for (;;) {
    const j = await waitJob(id, 300);
    for (;;) {
      const part = readOutput(id, { from: at, max: 1 << 20 });
      process.stderr.write(part.text);
      if (part.next === at) break;
      at = part.next;
    }
    if (ended(j)) return j;
  }
}

export async function runCli(words: string[]): Promise<number> {
  const [name, ...rest] = words;
  const code = (j: Job) => (j.state === "ok" ? 0 : ended(j) ? 1 : 0);
  try {
    switch (name) {
      case undefined: case "help": case "--help": case "-h":
        console.log(help(rest[0] ? actions.find((a) => a.name === rest[0]) : undefined));
        return 0;
      case "jobs":
        for (const j of listJobs(30)) console.log(`${j.state.padEnd(8)} ${j.id}  ${j.result?.summary ?? j.step ?? j.error?.split("\n")[0] ?? ""}`);
        return 0;
      case "status": { const j = readJob(rest[0]!); console.log(report(j)); return code(j); }
      case "log": statSync(outputFile(rest[0]!)); console.log(readOutput(rest[0]!, { max: 1 << 20 }).text); return 0;
      case "wait": { const j = await follow(rest[0]!); console.log(report(j)); return code(j); }
      case "stop": console.log(report(await stopJob(rest[0]!))); return 0;
    }
    const action = actions.find((a) => a.name === name!.replaceAll("-", "_"));
    if (!action) throw new Error(`no check ${name}; see: bun tools/quick/main.ts help`);
    if (rest.includes("--help")) return console.log(help(action)), 0;
    const detach = rest.includes("--detach");
    const args = z.object(action.schema).strict().parse(parse(action, rest.filter((w) => w !== "--detach")));
    const id = startJob(action.name, args);
    if (detach) return console.log(id), 0;
    process.on("SIGINT", () => void stopJob(id));
    const j = await follow(id);
    console.log(report(j));
    return code(j);
  } catch (e) {
    console.error(e instanceof z.ZodError ? z.prettifyError(e) : (e as Error).message);
    return 2;
  }
}
