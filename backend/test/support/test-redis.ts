// テストは中身を消しながら進むため、開発用(0番)とは別の番号を使う
export const TEST_REDIS_URL =
  process.env.TEST_REDIS_URL ?? "redis://127.0.0.1:6379/1";

if (["", "/", "/0"].includes(new URL(TEST_REDIS_URL).pathname)) {
  throw new Error("テスト用のRedisは、0番以外を指定する必要があります");
}
