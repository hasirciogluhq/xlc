import { defineGroup, groups } from "../../cli";
import { programs } from "./programs";
import { self } from "./self";

export const bench = defineGroup({
  name: "bench",
  summary: "measure: the compiler's build time (self), the speed of its programs (programs)",
  group: groups.measure,
  commands: [self, programs],
});
