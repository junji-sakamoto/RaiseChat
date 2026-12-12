import { defineConfig } from "vitest/config";
import { TEST_DATABASE_URL } from "./test/support/test-database.js";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    globalSetup: "test/support/global-setup.ts",
    env: { DATABASE_URL: TEST_DATABASE_URL },
    // 同じテスト用データベースを使うため、ファイルを1つずつ実行する
    fileParallelism: false,
  },
});
