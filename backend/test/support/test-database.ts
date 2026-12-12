// テストはデータを消しながら進むため、開発用とは別のデータベースを使う
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  "postgresql://raisechat:raisechat@127.0.0.1:5432/raisechat_test";

if (!new URL(TEST_DATABASE_URL).pathname.endsWith("_test")) {
  throw new Error("テスト用データベースの名前は _test で終わる必要があります");
}
