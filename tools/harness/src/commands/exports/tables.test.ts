import { expect, test } from "bun:test";
import { entries, line, source } from "./tables";

test("an entry names data and the machines that have it", () => {
  const text =
    line("kernel32.dll", "x64", "Sleep", false) +
    line("kernel32.dll", "x86", "Sleep", false) +
    line("kernel32.dll", "x86", "Old", false) +
    line("kernel32.dll", "x64", "Word", true) +
    line("hal.dll", "x64", "HalOnly", false);
  const all = entries(text);
  expect(all.get("kernel32.dll")).toEqual(["Old:i", "Sleep", "Word:dx"]);
  expect(all.get("hal.dll")).toEqual(["HalOnly"]);
  expect(source("hal.dll", all.get("hal.dll")!)).toEndWith('export const HAL: str = """\n    HalOnly\n    """\n');
});

test("a line that is not from `exports read` is refused", () => {
  expect(() => entries('kernel32.dll\tx64\ta"b\tcode\n')).toThrow();
  expect(() => entries("other.dll\tx64\ta\tcode\n")).toThrow();
});
