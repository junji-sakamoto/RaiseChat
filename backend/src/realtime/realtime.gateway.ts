import type { IncomingMessage } from "node:http";
import type { OnModuleDestroy } from "@nestjs/common";
import {
  type OnGatewayInit,
  WebSocketGateway,
  WebSocketServer,
} from "@nestjs/websockets";
import type { Server, Socket } from "socket.io";
import { readSessionToken } from "../auth/session-cookie.js";
import { SessionService } from "../auth/session.service.js";
import { isSameOrigin } from "../common/origin.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { RedisService } from "../redis/redis.service.js";
import type {
  ClientToServerEvents,
  InterServerEvents,
  ServerToClientEvents,
} from "./events.js";

type SocketData = { sessionId: string; userId: string; expiresAt: number };

export type RealtimeServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>;
type RealtimeSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>;

const EXPIRY_CHECK_MS = 60 * 1000;

const sessionRoom = (sessionId: string) => `session:${sessionId}`;
export const userRoom = (userId: string) => `user:${userId}`;
export const workspaceRoom = (workspaceId: string) =>
  `workspace:${workspaceId}`;
export const channelRoom = (channelId: string) => `channel:${channelId}`;

/** 所属によって出入りする部屋か。session: と user: は、つないでいる間変わらない */
const isMembershipRoom = (room: string) => /^(workspace|channel):/.test(room);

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
export class RealtimeGateway
  implements OnGatewayInit<RealtimeServer>, OnModuleDestroy
{
  @WebSocketServer()
  readonly server: RealtimeServer;

  private shared = false;
  private expiryTimer: NodeJS.Timeout | undefined;
  /** 人ごとの、部屋の計算の順番待ち */
  private readonly syncing = new Map<string, Promise<void>>();

  constructor(
    private readonly sessions: SessionService,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  /** 起動時に1回だけ呼ばれる。配信の共有と、接続のたびに行う確認を登録する */
  afterInit(server: RealtimeServer): void {
    // サーバーが複数台でも全員に届くよう、Redisを通して配信を共有する
    const adapter = this.redis.createSocketAdapter();
    if (adapter) server.adapter(adapter);
    this.shared = adapter !== null;

    server.use(async (socket, next) => {
      try {
        const session = await this.sessions.find(
          readSessionToken(socket.handshake.headers.cookie),
        );
        if (!session) return next(new Error("UNAUTHORIZED"));
        socket.data = {
          sessionId: session.id,
          userId: session.user.id,
          expiresAt: session.expiresAt,
        };
        next();
      } catch (error) {
        console.error("リアルタイム通信のログイン確認に失敗しました", error);
        next(new Error("INTERNAL_ERROR"));
      }
    });
    server.on("connection", (socket) => void this.admit(socket));
    server.on("rooms:sync", (userId) => void this.syncLocal(userId));

    this.expiryTimer = setInterval(
      () => this.disconnectExpired(),
      EXPIRY_CHECK_MS,
    );
    this.expiryTimer.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.expiryTimer);
  }

  /** ログアウトしたとき、そのログインで開いている接続をすべて切る */
  disconnectSession(sessionId: string): void {
    const room = sessionRoom(sessionId);
    // 切断の指示はRedis経由で伝わる。Redisが止まっていても切れるよう、先にこのサーバーの分を直接切る
    this.server.local.in(room).disconnectSockets(true);
    this.server.in(room).disconnectSockets(true);
  }

  /** ログインの期限が切れた接続を切る。30日はsetTimeoutの上限を超えるため、定期的に見て回る */
  disconnectExpired(): void {
    for (const socket of this.server.sockets.sockets.values()) {
      if (socket.data.expiresAt <= Date.now()) socket.disconnect(true);
    }
  }

  /**
   * 入る部屋を、今の所属に合わせる。招待、参加、キックなどをデータベースに保存した後に呼ぶ。
   * 失敗してもエラーは投げない。そのときは接続を切り、つなぎ直したときに計算し直す。
   */
  async syncUser(userId: string): Promise<void> {
    // Redisが止まっていても外せるよう、先にこのサーバーの分を直接行う
    await this.syncLocal(userId);
    if (this.shared) this.server.serverSideEmit("rooms:sync", userId);
  }

  toUser<Name extends keyof ServerToClientEvents>(
    userId: string,
    name: Name,
    ...data: Parameters<ServerToClientEvents[Name]>
  ): void {
    this.server.to(userRoom(userId)).emit(name, ...data);
  }

  toWorkspace<Name extends keyof ServerToClientEvents>(
    workspaceId: string,
    name: Name,
    ...data: Parameters<ServerToClientEvents[Name]>
  ): void {
    this.server.to(workspaceRoom(workspaceId)).emit(name, ...data);
  }

  /** 本人と、いくつかのワークスペースへ送る。複数の部屋にいる人にも1回だけ届く */
  toUserAndWorkspaces<Name extends keyof ServerToClientEvents>(
    userId: string,
    workspaceIds: string[],
    name: Name,
    ...data: Parameters<ServerToClientEvents[Name]>
  ): void {
    this.server
      .to([userRoom(userId), ...workspaceIds.map(workspaceRoom)])
      .emit(name, ...data);
  }

  toChannel<Name extends keyof ServerToClientEvents>(
    channelId: string,
    name: Name,
    ...data: Parameters<ServerToClientEvents[Name]>
  ): void {
    this.server.to(channelRoom(channelId)).emit(name, ...data);
  }

  /** 削除したチャンネルの部屋を空にする */
  closeChannel(channelId: string): void {
    const room = channelRoom(channelId);
    // Redisが止まっていても空にできるよう、先にこのサーバーの分を直接行う
    this.server.local.in(room).socketsLeave(room);
    this.server.in(room).socketsLeave(room);
  }

  /** つながった直後の処理 */
  private async admit(socket: RealtimeSocket): Promise<void> {
    const { sessionId, userId } = socket.data;
    try {
      await socket.join([sessionRoom(sessionId), userRoom(userId)]);
      // つなぐ途中のログアウトでは、まだ部屋にいないため切断の指示が届かない。
      // 部屋に入った後でデータベースを見直せば、どちらが先でも必ず切れる
      if (!(await this.sessions.isActive(sessionId))) {
        socket.disconnect(true);
        return;
      }
      await this.syncLocal(userId);
      socket.emit("ready");
    } catch (error) {
      console.error("リアルタイム通信の準備に失敗しました", error);
      socket.disconnect(true);
    }
  }

  /** 同じ人の計算は順番に行う。同時に行うと、古い所属で上書きすることがある */
  private syncLocal(userId: string): Promise<void> {
    const previous = this.syncing.get(userId) ?? Promise.resolve();
    const current = previous
      .then(() => this.applyRooms(userId))
      .catch((error: unknown) => {
        // 届いてはいけない人に届くより、切ってつなぎ直してもらうほうが安全
        console.error("配信先の更新に失敗したため、接続を切ります", error);
        for (const socket of this.localSockets(userId)) socket.disconnect(true);
      })
      .finally(() => {
        if (this.syncing.get(userId) === current) this.syncing.delete(userId);
      });
    this.syncing.set(userId, current);
    return current;
  }

  private async applyRooms(userId: string): Promise<void> {
    // つないでいない人の分は調べない。この後でつないだ人は、そのときに計算する
    if (this.localSockets(userId).length === 0) return;
    const memberships = await this.prisma.workspaceMember.findMany({
      where: { userId },
      select: {
        workspaceId: true,
        workspace: {
          select: {
            channels: {
              where: { members: { some: { userId } } },
              select: { id: true },
            },
          },
        },
      },
    });
    const rooms = new Set(
      memberships.flatMap(({ workspaceId, workspace }) => [
        workspaceRoom(workspaceId),
        ...workspace.channels.map(({ id }) => channelRoom(id)),
      ]),
    );
    for (const socket of this.localSockets(userId)) {
      for (const room of socket.rooms) {
        if (isMembershipRoom(room) && !rooms.has(room)) await socket.leave(room);
      }
      await socket.join([...rooms]);
    }
  }

  private localSockets(userId: string): RealtimeSocket[] {
    const { adapter, sockets } = this.server.sockets;
    return [...(adapter.rooms.get(userRoom(userId)) ?? [])].flatMap(
      (id) => sockets.get(id) ?? [],
    );
  }
}
