import { execFileSync } from "node:child_process";
import { TEST_DATABASE_URL } from "./test-database.js";

/** テストの前に1回だけ、テスト用データベースを作り、表を最新にする */
export default function setup() {
  try {
    execFileSync(
      process.execPath,
      ["node_modules/prisma/build/index.js", "migrate", "deploy"],
      {
        env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
        stdio: "pipe",
      },
    );
  } catch (error) {
    const detail =
      error instanceof Error && "stderr" in error ? String(error.stderr) : "";
    throw new Error(
      `テスト用データベースを準備できません。npm run db:up を実行しましたか？\n${detail}`,
    );
  }
}
