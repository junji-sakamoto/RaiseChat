import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { TEST_DATABASE_URL } from "./tests/test-database.ts";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    globalSetup: "tests/global-setup.ts",
    env: { DATABASE_URL: TEST_DATABASE_URL },
    // 同じテスト用データベースを使うため、ファイルを1つずつ実行する
    fileParallelism: false,
  },
});
