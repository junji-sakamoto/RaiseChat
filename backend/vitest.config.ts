import { defineConfig } from "vitest/config";
import { TEST_DATABASE_URL } from "./test/support/test-database.js";
import { TEST_REDIS_URL } from "./test/support/test-redis.js";
import { TEST_UPLOAD_DIR } from "./test/support/test-storage.js";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    globalSetup: "test/support/global-setup.ts",
    env: {
      DATABASE_URL: TEST_DATABASE_URL,
      REDIS_URL: TEST_REDIS_URL,
      // 添付ファイルは、開発用とは別のフォルダに置く
      UPLOAD_DIR: TEST_UPLOAD_DIR,
    },
    // 同じテスト用データベースを使うため、ファイルを1つずつ実行する
    fileParallelism: false,
  },
});
