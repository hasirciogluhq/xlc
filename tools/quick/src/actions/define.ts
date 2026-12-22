// How a check is declared. The CLI and the MCP server read the same declaration.
import type { z } from "zod";
import type { Result } from "../job";
import type { JobContext } from "../worker";

export interface Action {
  name: string;
  /** What it does and when to use it: the description of the MCP tool. */
  summary: string;
  schema: z.ZodRawShape;
  /** The argument the CLI takes without a name. */
  positional?: string;
  /** Leave the scratch folder of the job in place. */
  keepsFiles?: boolean;
  run(ctx: JobContext, args: any): Promise<Result>;
}

export function define<S extends z.ZodRawShape>(
  a: Omit<Action, "schema" | "run"> & { schema: S; run(ctx: JobContext, args: z.infer<z.ZodObject<S>>): Promise<Result> },
): Action {
  return a as unknown as Action;
}
