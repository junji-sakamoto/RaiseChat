import { defineConfig, devices } from "@playwright/test";

// 開発用(3000番、5173番)と同時に動かせるよう、別の番号を使う
const PORT = 3200;
const url = `http://localhost:${PORT}`;

/**
 * 公開時と同じく、ビルドした画面をバックエンドから配って確かめる。
 * データベースとRedisは、バックエンドの自動テストと同じテスト用を使う(同時には動かさない)。
 */
export default defineConfig({
  testDir: "e2e",
  forbidOnly: Boolean(process.env.CI),
  // 失敗したときだけ、操作の記録を test-results/ に残す
  use: { baseURL: url, actionTimeout: 10_000, trace: "retain-on-failure", locale: "ja-JP" },
  projects: [{ name: "chromium", use: devices["Desktop Chrome"] }],
  webServer: {
    command: "npm run db:migrate && npm start",
    cwd: "../backend",
    url: `${url}/api/health`,
    env: {
      PORT: String(PORT),
      DATABASE_URL:
        "postgresql://raisechat:raisechat@127.0.0.1:5432/raisechat_test",
      REDIS_URL: "redis://127.0.0.1:6379/1",
      // 添付ファイルは、開発用とは別のフォルダ(backend/uploads/e2e)に置く
      UPLOAD_DIR: "uploads/e2e",
    },
  },
});
