import { createServer } from "node:http";
import nextEnv from "@next/env";
import next from "next";
import { parseEnv } from "@/lib/env";
import { startRealtime } from "@/server/realtime/io";

async function main() {
  const dev = process.env.NODE_ENV !== "production";
  nextEnv.loadEnvConfig(process.cwd(), dev);
  const { PORT: port } = parseEnv(process.env);

  // 1つのHTTPサーバーを、Next.js(画面とAPI)とSocket.IO(配信)で共用する
  const httpServer = createServer();
  const app = next({ dev, port, httpServer });
  await app.prepare();

  const handle = app.getRequestHandler();
  httpServer.on("request", (req, res) => void handle(req, res));
  startRealtime(httpServer);

  httpServer.once("error", (error: NodeJS.ErrnoException) => {
    console.error(
      error.code === "EADDRINUSE"
        ? `ポート${port}は使用中です。起動済みのアプリを止めるか、.env の PORT を変えてください。`
        : error,
    );
    process.exit(1);
  });
  httpServer.listen(port, () => {
    console.log(
      `RaiseChat: http://localhost:${port} (${dev ? "開発" : "本番"}モード)`,
    );
  });
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
