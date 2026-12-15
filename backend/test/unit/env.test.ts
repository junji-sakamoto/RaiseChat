import { describe, expect, it } from "vitest";
import { parseEnv } from "../../src/common/env.js";

const DATABASE_URL = "postgresql://user:secret@localhost:5432/app";

describe("parseEnv", () => {
  it("正しい設定を読み取り、省略した項目は初期値にする", () => {
    expect(parseEnv({ DATABASE_URL })).toEqual({
      DATABASE_URL,
      HOST: "127.0.0.1",
      PORT: 3000,
      FILE_STORAGE: "local",
      UPLOAD_DIR: "uploads",
    });
  });

  it("ファイルの保存先を supabase にするなら、接続先とキーがないと断る", () => {
    const SUPABASE_URL = "https://abcd.supabase.co";
    const SUPABASE_SECRET_KEY = "sb_secret_value";
    const supabase = { DATABASE_URL, FILE_STORAGE: "supabase" };
    expect(() => parseEnv(supabase)).toThrow(/SUPABASE_URL/);
    expect(() => parseEnv({ ...supabase, SUPABASE_URL })).toThrow(
      /SUPABASE_SECRET_KEY/,
    );
    expect(
      parseEnv({ ...supabase, SUPABASE_URL, SUPABASE_SECRET_KEY }).FILE_STORAGE,
    ).toBe("supabase");
    // 暗号化しない接続先は断り、キーをエラーに含めない
    const parse = () =>
      parseEnv({
        ...supabase,
        SUPABASE_URL: "http://abcd.supabase.co",
        SUPABASE_SECRET_KEY,
      });
    expect(parse).toThrow(/SUPABASE_URL/);
    expect(parse).not.toThrow(/sb_secret/);
  });

  it("PORTを数値に変換する", () => {
    expect(parseEnv({ DATABASE_URL, PORT: "8080" }).PORT).toBe(8080);
  });

  it("REDIS_URLの形が違うと、値を見せずに断る", () => {
    const REDIS_URL = "redis://:secret@localhost:6379";
    expect(parseEnv({ DATABASE_URL, REDIS_URL }).REDIS_URL).toBe(REDIS_URL);
    const parse = () =>
      parseEnv({ DATABASE_URL, REDIS_URL: "https://:secret@localhost" });
    expect(parse).toThrow(/REDIS_URL/);
    expect(parse).not.toThrow(/secret/);
  });

  it("DATABASE_URLがなければ、足りない項目を伝える", () => {
    expect(() => parseEnv({})).toThrow(/DATABASE_URL/);
  });

  it.each([
    DATABASE_URL,
    "postgresql://postgres.ref:secret@aws-1.pooler.supabase.com:5432/postgres",
  ])("正しい形の接続先 %s を受け付ける", (url) => {
    expect(parseEnv({ DATABASE_URL: url }).DATABASE_URL).toBe(url);
  });

  it.each([
    ["先頭が2回ある", "postgresql://postgresql://user:secret@host:5432/app"],
    ["パスワードがない", "postgresql://user@host:5432/secret"],
    ["データベース名がない", "postgresql://user:secret@host:5432"],
    ["@ がない", "postgresql://host/user:secret/app"],
    ["パスワードに / がある", "postgresql://user:sec/ret-secret@host:5432/app"],
    ["前後に [ ] がある", "postgresql://user:[secret]@host:5432/app"],
    ["前に [ が残っている", "postgresql://user:[secret@host:5432/app"],
    ["後ろに ] が残っている", "postgresql://user:secret]@host:5432/app"],
  ])("形の崩れた接続先を、値を見せずに断る: %s", (_name, url) => {
    const parse = () => parseEnv({ DATABASE_URL: url });
    expect(parse).toThrow(/DATABASE_URL/);
    expect(parse).not.toThrow(/secret/);
  });

  it("エラーに設定値を含めない", () => {
    const parse = () => parseEnv({ DATABASE_URL: "mysql://user:secret@host/db" });
    expect(parse).toThrow(/DATABASE_URL/);
    expect(parse).not.toThrow(/secret/);
  });
});
