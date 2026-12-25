// Every command of the harness, in the order `harness help` lists them.
import type { CommandFactory } from "../cli";
import { bench } from "./bench";
import { build } from "./build";
import { cross } from "./cross";
import { e2e } from "./e2e";
import { fuzz } from "./fuzz";
import { native } from "./native";
import { run } from "./run";
import { selfhost } from "./selfhost";
import { test } from "./test";
import { toolchainCommands } from "./toolchain";
import { unit } from "./unit";

export const commands: readonly CommandFactory[] = [
  ...toolchainCommands,
  build,
  run,
  unit,
  e2e,
  test,
  native,
  fuzz,
  selfhost,
  cross,
  bench,
];
