import { existsSync } from "node:fs";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { AppModule } from "./app.module.js";
import { configureApp } from "./common/configure-app.js";
import { parseEnv } from "./common/env.js";

async function main() {
  // 接続先などは、リポジトリの一番上の .env から読む。公開先では環境変数を使う
  const rootEnv = new URL("../../.env", import.meta.url);
  if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);
  const { HOST, PORT } = parseEnv(process.env);

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
    logger: ["warn", "error", "fatal"],
  });
  configureApp(app);
  app.enableShutdownHooks();
  await app.listen(PORT, HOST);
  console.log(`RaiseChatのAPI: http://localhost:${PORT}/api/health`);
}

main().catch((error: NodeJS.ErrnoException) => {
  console.error(
    error.code === "EADDRINUSE"
      ? "ポートが使用中です。起動済みのアプリを止めてください。"
      : error.message,
  );
  process.exit(1);
});
