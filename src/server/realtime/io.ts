import type { Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import type { ClientToServerEvents, ServerToClientEvents } from "@/lib/events";

export type RealtimeServer = Server<ClientToServerEvents, ServerToClientEvents>;

// server.ts と Next.js のAPIは別々に読み込まれ、普通の変数は共有できない。
// 同じプロセス内で共通の globalThis を受け渡しに使う
const globalForIo = globalThis as typeof globalThis & {
  raisechatIo?: RealtimeServer;
};

/** 起動時に server.ts から1回だけ呼ぶ */
export function startRealtime(httpServer: HttpServer): RealtimeServer {
  const io: RealtimeServer = new Server(httpServer);
  globalForIo.raisechatIo = io;
  return io;
}

/** APIから配信するときに使う */
export function getIo(): RealtimeServer {
  if (!globalForIo.raisechatIo) {
    throw new Error(
      "Socket.IOが起動していません。next dev ではなく npm run dev で起動してください。",
    );
  }
  return globalForIo.raisechatIo;
}
