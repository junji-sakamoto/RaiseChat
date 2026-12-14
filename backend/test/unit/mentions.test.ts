import { expect, it } from "vitest";
import { mentionedLoginIds } from "../../src/messages/mentions.js";

it.each([
  ["@tanaka おはよう", ["tanaka"]],
  ["確認です@tanakaさん、@sato_1。", ["tanaka", "sato_1"]],
  ["(@tanaka)\n@sato", ["tanaka", "sato"]],
  ["@tanaka @tanaka", ["tanaka"]],
  ["**@tanaka**", ["tanaka"]],
])("宛先を取り出す: %s", (body, expected) => {
  expect(mentionedLoginIds(body)).toEqual(expected);
});

it.each([
  "tanaka",
  "@ab",
  "@Tanaka",
  `@${"a".repeat(21)}`,
  "a@tanaka.com",
  "@tanaka@example.com",
  "@@tanaka",
  "https://example.com/@tanaka",
  "`@tanaka`",
  "``a ` @tanaka``",
  "```\n@tanaka\n```",
  "~~~ts\n@tanaka\n~~~",
  "```\n閉じていない @tanaka",
])("宛先ではないものを除く: %s", (body) => {
  expect(mentionedLoginIds(body)).toEqual([]);
});

it("コードの外は、前後に何があっても取り出す", () => {
  const body = "@aaa `@bbb` @ccc\n```\n@ddd\n```\n@eee ```@fff``` @ggg";
  expect(mentionedLoginIds(body)).toEqual(["aaa", "ccc", "eee", "ggg"]);
});

it("長い本文でも、すぐに終わる", () => {
  const start = performance.now();
  for (const part of ["`", "` ``", "@", "~~~\n", "```\n", "@aaa", "`a"]) {
    mentionedLoginIds(part.repeat(4000).slice(0, 4000));
  }
  expect(performance.now() - start).toBeLessThan(1000);
});
