import { describe, expect, it } from "vitest";
import { registerSchema } from "../../src/auth/auth-schema.js";

const isValid = (loginId: string, password = "password1") =>
  registerSchema.safeParse({ loginId, password }).success;

describe("registerSchema", () => {
  it.each(["abc", "a".repeat(20), "user_01"])("ID %s を受け付ける", (id) => {
    expect(isValid(id)).toBe(true);
  });

  it.each(["ab", "a".repeat(21), "User", "user-1", "ゆーざー", "abc\n", ""])(
    "ID %j を断る",
    (id) => {
      expect(isValid(id)).toBe(false);
    },
  );

  it.each(["12345678", "a".repeat(72), "p@ss-W0rd!"])(
    "パスワード %s を受け付ける",
    (password) => {
      expect(isValid("abc", password)).toBe(true);
    },
  );

  it.each(["1234567", "a".repeat(73), "パスワードです。", "pass word1"])(
    "パスワード %j を断る",
    (password) => {
      expect(isValid("abc", password)).toBe(false);
    },
  );
});
