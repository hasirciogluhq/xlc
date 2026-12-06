// Colors, through picocolors: on when stdout is a terminal, off with NO_COLOR or --no-color.
import pc from "picocolors";

export type Colors = ReturnType<typeof pc.createColors>;

let colors: Colors = pc.createColors(Bun.enableANSIColors && !Bun.env.NO_COLOR);

export function setColor(on: boolean): void {
  colors = pc.createColors(on && Bun.enableANSIColors);
}

/** The current colors; plain strings when colors are off. */
export const style = (): Colors => colors;
