import { Injectable } from "@nestjs/common";
import type { UnreadCounts } from "../common/api-types.js";
import {
  messageNotFound,
  PermissionsService,
} from "../permissions/permissions.service.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { RealtimeGateway } from "../realtime/realtime.gateway.js";
import type { MarkReadInput } from "./channel-schema.js";

/** 未読とメンションの件数(docs/04-database.md の3) */
@Injectable()
export class UnreadService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionsService,
    private readonly realtime: RealtimeGateway,
  ) {}

  /** 渡したチャンネルの未読をまとめて数え、IDから件数を引く関数を返す */
  async counts(
    userId: string,
    channelIds: string[],
  ): Promise<(channelId: string) => UnreadCounts> {
    if (channelIds.length === 0) return emptyCounts;
    const [unread, mentions] = await Promise.all([
      this.prisma.$queryRaw<{ channelId: string; count: number }[]>`
        SELECT m."channelId", count(*)::int AS count
        FROM "ChannelMember" cm
        JOIN "Message" m
          ON m."channelId" = cm."channelId" AND m."createdAt" > cm."lastReadAt"
        WHERE cm."userId" = ${userId}::uuid
          AND cm."channelId" = ANY(${channelIds}::uuid[])
          AND m."authorId" <> cm."userId"
          AND m."parentId" IS NULL
          AND m."deletedAt" IS NULL
        GROUP BY m."channelId"`,
      this.prisma.mention.findMany({
        where: {
          userId,
          readAt: null,
          message: { channelId: { in: channelIds } },
        },
        orderBy: { message: { createdAt: "asc" } },
        select: { message: { select: { channelId: true, parentId: true } } },
      }),
    ]);
    const all = new Map(channelIds.map((id) => [id, emptyCounts()]));
    for (const { channelId, count } of unread) {
      const counts = all.get(channelId);
      if (counts) counts.unreadCount = count;
    }
    for (const { message } of mentions) {
      const { channelId, parentId } = message;
      const counts = all.get(channelId);
      if (!counts) continue;
      if (!parentId) {
        counts.mentionCount++;
        continue;
      }
      const thread = counts.threadMentions.find((t) => t.parentId === parentId);
      if (thread) thread.count++;
      else counts.threadMentions.push({ parentId, count: 1 });
    }
    return (channelId) => all.get(channelId) ?? emptyCounts();
  }

  /**
   * messageId まで読んだことにする。今の時刻を使うと、まだ画面に届いていない投稿まで既読になるため、
   * どこまで読んだかを受け取る。返信のIDなら、そのスレッドの中のメンションだけを既読にする。
   */
  async read(
    userId: string,
    channelId: string,
    { messageId }: MarkReadInput,
  ): Promise<void> {
    const { workspaceId } = await this.permissions.requireChannelMember(
      userId,
      channelId,
    );
    const message = await this.prisma.message.findFirst({
      where: { id: messageId, channelId },
      select: { parentId: true, createdAt: true },
    });
    if (!message) throw messageNotFound();
    const { parentId, createdAt } = message;

    const mentions = await this.prisma.mention.updateMany({
      where: {
        userId,
        readAt: null,
        message: { channelId, parentId, createdAt: { lte: createdAt } },
      },
      data: { readAt: new Date() },
    });
    let changed = mentions.count > 0;
    if (!parentId) {
      const { count } = await this.prisma.channelMember.updateMany({
        // 前には戻さない
        where: { channelId, userId, lastReadAt: { lt: createdAt } },
        data: { lastReadAt: createdAt },
      });
      changed ||= count > 0;
    }
    // 同じ人が開いている、ほかの画面の件数も消す
    if (changed) this.realtime.toUser(userId, "unread:changed", { workspaceId });
  }
}

const emptyCounts = (): UnreadCounts => ({
  unreadCount: 0,
  mentionCount: 0,
  threadMentions: [],
});
