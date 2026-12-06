import { env } from "./env";
import { flags } from "./flags";
import { setup } from "./setup";
import { std } from "./std";
import { xlc } from "./xlc";

export const toolchainCommands = [setup, env, xlc, std, flags] as const;
