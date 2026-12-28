// Every command of the harness, in the order `harness help` lists them.
import type { CommandFactory } from "../cli";
import { bench } from "./bench";
import { build } from "./build";
import { cross } from "./cross";
import { e2e } from "./e2e";
import { exportsCommand } from "./exports";
import { fuzz } from "./fuzz";
import { listingCommand } from "./listing";
import { native } from "./native";
import { run } from "./run";
import { selfhost } from "./selfhost";
import { test } from "./test";
import { toolchainCommands } from "./toolchain";
import { unit } from "./unit";
import { vm } from "./vm";

export const commands: readonly CommandFactory[] = [
  ...toolchainCommands,
  build,
  run,
  unit,
  e2e,
  vm,
  test,
  native,
  exportsCommand,
  listingCommand,
  fuzz,
  selfhost,
  cross,
  bench,
];
