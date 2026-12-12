import type { Server as HttpServer } from "node:http";
import { type DefaultEventsMap, Server } from "socket.io";
import type { ClientToServerEvents, ServerToClientEvents } from "@/lib/events";
import { findSession, readSessionToken } from "@/server/auth/session";
import { isSameOrigin } from "@/server/origin";

type SocketData = { userId: string };

export type RealtimeServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  DefaultEventsMap,
  SocketData
>;

// server.ts と Next.js のAPIは別々に読み込まれ、普通の変数は共有できない。
// 同じプロセス内で共通の globalThis を受け渡しに使う
const globalForIo = globalThis as typeof globalThis & {
  raisechatIo?: RealtimeServer;
};

const sessionRoom = (sessionId: string) => `session:${sessionId}`;
export const userRoom = (userId: string) => `user:${userId}`;

/** 起動時に server.ts から1回だけ呼ぶ */
export function startRealtime(httpServer: HttpServer): RealtimeServer {
  const io: RealtimeServer = new Server(httpServer, {
    // 別のサイトからの接続を断る。同じサイトからのGETにはOriginが付かないことがある
    allowRequest: (request, callback) => {
      const { origin, host } = request.headers;
      callback(null, !origin || isSameOrigin(origin, host));
    },
  });

  io.use(async (socket, next) => {
    try {
      const session = await findSession(
        readSessionToken(socket.handshake.headers.cookie),
      );
      if (!session) return next(new Error("UNAUTHORIZED"));
      socket.data.userId = session.user.id;
      await socket.join([sessionRoom(session.id), userRoom(session.user.id)]);
      next();
    } catch (error) {
      console.error("リアルタイム通信のログイン確認に失敗しました", error);
      next(new Error("INTERNAL_ERROR"));
    }
  });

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

/** ログアウトしたとき、そのログインで開いている接続をすべて切る */
export function disconnectSession(sessionId: string): void {
  getIo().in(sessionRoom(sessionId)).disconnectSockets(true);
}
