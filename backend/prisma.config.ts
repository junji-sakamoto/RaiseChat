import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";
import { databaseConnection } from "./src/common/database-connection.js";

// 接続先は、リポジトリの一番上の .env から読む。公開先では環境変数を使う
const rootEnv = new URL("../.env", import.meta.url);
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // コード生成だけなら接続先は不要なので、未設定でもここでは止めない
  datasource: {
    url: process.env.DATABASE_URL
      ? databaseConnection(process.env).migrationUrl
      : "",
  },
});
