import type { Action } from "./define";
import { benchCompiler, benchLangs, benchQuick } from "./bench";
import { benchFull } from "./bench-full";
import { asm, check, cross, determinism, dump, run } from "./programs";
import { e2e, native, selfhost, smoke, unit } from "./suites";
import { build, clean, doctor } from "./tree";

export type { Action } from "./define";

export const actions: readonly Action[] = [
  build, run, check, dump, asm, cross, determinism,
  unit, e2e, native, selfhost, smoke,
  benchQuick, benchLangs, benchCompiler, benchFull,
  doctor, clean,
];

export function findAction(name: string): Action {
  const a = actions.find((x) => x.name === name);
  if (!a) throw new Error(`no check ${name}`);
  return a;
}
