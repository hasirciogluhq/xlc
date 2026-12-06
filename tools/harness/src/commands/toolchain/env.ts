import { defineCommand, groups } from "../../cli";
import { host } from "../../lib/host";
import { log } from "../../lib/output";
import { repo } from "../../lib/paths";
import { pin } from "../../toolchain";

export const env = defineCommand({
  name: "env",
  summary: "print the toolchain: the released xlc, the stdlib, the pins and the host",
  group: groups.toolchain,
  async action({ toolchain }) {
    const { xlc, std } = await toolchain.setup();
    const rows = [
      ["xlc", xlc.path],
      ["std", std],
      ["xlc version", pin.xlc.version],
      ["std tag", `${pin.std.tag} (${pin.std.commit.slice(0, 12)})`],
      ["host", `${host.os()}-${host.arch()}, ${host.cpus} CPUs`],
      ["bun", Bun.version],
      ["cache", repo.cache()],
    ];
    await log.print(rows.map(([k, v]) => `${k!.padEnd(12)} ${v}`).join("\n") + "\n");
    return 0;
  },
});
