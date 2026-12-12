import { expect, it } from "vitest";
import { isSameOrigin } from "../../src/common/origin.js";

it.each([
  ["https://chat.example.com", "chat.example.com", true],
  ["http://localhost:3000", "localhost:3000", true],
  ["http://localhost:4000", "localhost:3000", false],
  ["https://evil.example", "chat.example.com", false],
  ["https://chat.example.com.evil.example", "chat.example.com", false],
  ["null", "chat.example.com", false],
  [null, "chat.example.com", false],
])("%s から %s への送信は %s", (origin, host, expected) => {
  expect(isSameOrigin(origin, host)).toBe(expected);
});
