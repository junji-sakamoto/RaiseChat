import { describe, expect, it } from "vitest";
import { parseEnv } from "../../src/common/env.js";

const DATABASE_URL = "postgresql://user:secret@localhost:5432/app";

describe("parseEnv", () => {
  it("正しい設定を読み取り、HOSTとPORTがなければ初期値にする", () => {
    expect(parseEnv({ DATABASE_URL })).toEqual({
      DATABASE_URL,
      HOST: "127.0.0.1",
      PORT: 3000,
    });
  });

  it("PORTを数値に変換する", () => {
    expect(parseEnv({ DATABASE_URL, PORT: "8080" }).PORT).toBe(8080);
  });

  it("DATABASE_URLがなければ、足りない項目を伝える", () => {
    expect(() => parseEnv({})).toThrow(/DATABASE_URL/);
  });

  it("エラーに設定値を含めない", () => {
    const parse = () => parseEnv({ DATABASE_URL: "mysql://user:secret@host/db" });
    expect(parse).toThrow(/DATABASE_URL/);
    expect(parse).not.toThrow(/secret/);
  });
});
