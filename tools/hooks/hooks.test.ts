// `bun test tools/hooks`: starts the hooks as Claude Code does. The rules have their own tests beside the code.
import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "pathe";

const harness = resolve(import.meta.dir, "../harness/main.ts");
const main = resolve(import.meta.dir, "main.xl");

function hook(mode: string, root: string, call: object) {
  const p = Bun.spawnSync([process.execPath, harness, "run", "--raw", main, mode], {
    stdin: Buffer.from(JSON.stringify(call)),
    env: { ...Bun.env, CLAUDE_PROJECT_DIR: root },
  });
  const out = p.stdout.toString();
  return { code: p.exitCode, answer: out ? JSON.parse(out) : undefined };
}

test("the tests of the rules pass", () => {
  const p = Bun.spawnSync([process.execPath, harness, "run", "-f", "--test", main]);
  expect(p.stdout.toString()).toContain("passed");
  expect(p.exitCode).toBe(0);
}, 60_000);

test("a call that breaks a rule is refused; a fine one gets no answer", () => {
  const bash = (command: string) => hook("pre", "/r", { tool_name: "Bash", cwd: "/r", tool_input: { command } });
  expect(bash("xl build").answer.hookSpecificOutput.permissionDecision).toBe("deny");
  expect(bash("git status")).toEqual({ code: 0, answer: undefined });
}, 60_000);

test("a syntax error is reported after the edit", () => {
  const root = mkdtempSync(join(tmpdir(), "hooks-"));
  try {
    mkdirSync(join(root, "src"));
    const file = join(root, "src", "a.xl");
    const edit = () => hook("post", root, { tool_name: "Edit", tool_input: { file_path: file } });
    writeFileSync(file, "fn a() -> i32 { return 1 }\n");
    expect(edit()).toEqual({ code: 0, answer: undefined });
    writeFileSync(file, "fn a() -> i32 {\n    local b = 1;\n    return b\n}\n");
    const { decision, reason } = edit().answer;
    expect(decision).toBe("block");
    expect(reason).toContain("E0002");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 60_000);
