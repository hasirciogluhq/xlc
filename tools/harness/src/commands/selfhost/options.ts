// The options of `selfhost` and the parts they select.
import { InvalidArgumentError } from "commander";
import { HarnessError } from "../../lib/errors";

export const PARTS = ["chain", "stage1", "stage3", "diff", "digests", "xl"] as const;
export type Part = (typeof PARTS)[number];

/** Shard `index` of `count`, from 1. */
export interface Shard {
  index: number;
  count: number;
}

export interface SelfhostOptions {
  out?: string;
  xl?: string;
  stage1?: boolean;
  digests?: string;
  jobs: number;
  only?: string;
  stage3?: string;
  shard?: Shard;
}

/** Parses `K/N`, 1 <= K <= N. */
export function parseShard(value: string): Shard {
  const m = /^([0-9]+)\/([0-9]+)$/.exec(value);
  const index = Number(m?.[1]);
  const count = Number(m?.[2]);
  if (!m || count < 1 || index < 1 || index > count) throw new InvalidArgumentError("not K/N with 1 <= K <= N");
  return { index, count };
}

const refuse = (message: string): never => {
  throw new HarnessError(message);
};

/**
 * The parts to run. Without --only: chain, stage3 and xl; with --stage1 also stage1 and diff;
 * with --digests also digests. `diff` with --digests runs digests too, as the diff of the shell
 * script did.
 */
export function partsOf(opts: SelfhostOptions): Set<Part> {
  let list: string[];
  if (opts.only === undefined) {
    list = ["chain", "stage3", "xl"];
    if (opts.stage1) list.push("stage1", "diff");
    if (opts.digests) list.push("digests");
  } else {
    list = opts.only.split(",").filter((p) => p !== "");
  }
  for (const p of list) if (!PARTS.includes(p as Part)) refuse(`unknown part '${p}' (${PARTS.join(", ")})`);
  const parts = new Set(list as Part[]);
  const want = (p: Part) => parts.has(p);
  if (opts.digests && want("diff")) parts.add("digests");
  if (want("digests") && !opts.digests) refuse("the digests part needs --digests <file>");
  if (opts.digests && !want("digests")) refuse("--digests needs the digests part");
  if ((want("stage1") || want("diff")) && !opts.stage1) refuse("--only stage1 and diff need --stage1");
  if (want("chain") && opts.stage3) refuse("--stage3 is for a run without chain");
  if (!want("chain") && !opts.stage3 && (want("stage3") || want("diff") || want("digests") || want("xl"))) {
    refuse("without chain, --stage3 names the stage 3 to check");
  }
  if (opts.out && !want("chain")) refuse("-o needs chain");
  if (opts.shard && !want("diff")) refuse("--shard is for the diff part");
  return parts;
}
