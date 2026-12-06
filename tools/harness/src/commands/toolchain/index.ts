import { env } from "./env";
import { flags } from "./flags";
import { pinXlc } from "./pin-xlc";
import { setup } from "./setup";
import { std } from "./std";
import { xlc } from "./xlc";
import { xlcVersion } from "./xlc-version";

export const toolchainCommands = [setup, env, xlc, xlcVersion, std, flags, pinXlc] as const;
