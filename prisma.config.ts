import nextEnv from "@next/env";
import { defineConfig } from "prisma/config";

nextEnv.loadEnvConfig(process.cwd());

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // コード生成だけなら接続先は不要なので、未設定でもここでは止めない
  datasource: { url: process.env.DATABASE_URL ?? "" },
});
