import type { IncomingMessage } from "node:http";
import {
  type OnGatewayInit,
  WebSocketGateway,
  WebSocketServer,
} from "@nestjs/websockets";
import type { DefaultEventsMap, Server } from "socket.io";
import { readSessionToken } from "../auth/session-cookie.js";
import { SessionService } from "../auth/session.service.js";
import { isSameOrigin } from "../common/origin.js";
import { RedisService } from "../redis/redis.service.js";
import type { ClientToServerEvents, ServerToClientEvents } from "./events.js";

type SocketData = { userId: string };

export type RealtimeServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  DefaultEventsMap,
  SocketData
>;

const sessionRoom = (sessionId: string) => `session:${sessionId}`;
export const userRoom = (userId: string) => `user:${userId}`;

/** Socket.IOの接続と配信。サーバーからの配信専用で、書き込みはAPIで受ける */
@WebSocketGateway({
  // 別のサイトからの接続を断る。同じサイトからのGETにはOriginが付かないことがある
  allowRequest: (
    request: IncomingMessage,
    callback: (error: string | null, success: boolean) => void,
  ) => {
    const { origin, host } = request.headers;
    callback(null, !origin || isSameOrigin(origin, host));
  },
})
export class RealtimeGateway implements OnGatewayInit<RealtimeServer> {
  @WebSocketServer()
  readonly server: RealtimeServer;

  constructor(
    private readonly sessions: SessionService,
    private readonly redis: RedisService,
  ) {}

  /** 起動時に1回だけ呼ばれる。配信の共有と、接続のたびに行うログイン確認を登録する */
  afterInit(server: RealtimeServer): void {
    // サーバーが複数台でも全員に届くよう、Redisを通して配信を共有する
    const adapter = this.redis.createSocketAdapter();
    if (adapter) server.adapter(adapter);

    server.use(async (socket, next) => {
      try {
        const session = await this.sessions.find(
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
  }

  /** ログアウトしたとき、そのログインで開いている接続をすべて切る */
  disconnectSession(sessionId: string): void {
    const room = sessionRoom(sessionId);
    // 切断の指示はRedis経由で伝わる。Redisが止まっていても切れるよう、先にこのサーバーの分を直接切る
    this.server.local.in(room).disconnectSockets(true);
    this.server.in(room).disconnectSockets(true);
  }
}
