import { Injectable } from "@nestjs/common";
import { ApiError } from "../common/api-error.js";
import type { Message, MessagePage } from "../common/api-types.js";
import {
  isForeignKeyViolation,
  isRecordNotFound,
} from "../common/prisma-errors.js";
import type { Prisma } from "../generated/prisma/client.js";
import {
  channelNotFound,
  PermissionsService,
} from "../permissions/permissions.service.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { RealtimeGateway } from "../realtime/realtime.gateway.js";
import type { MessageInput } from "./message-schema.js";

const PAGE_SIZE = 50;

const columns = {
  id: true,
  channelId: true,
  author: { select: { id: true, loginId: true, displayName: true } },
  body: true,
  createdAt: true,
  editedAt: true,
  deletedAt: true,
} as const;

type Row = Prisma.MessageGetPayload<{ select: typeof columns }>;

const toMessage = ({
  createdAt,
  editedAt,
  deletedAt,
  ...message
}: Row): Message => ({
  ...message,
  createdAt: createdAt.toISOString(),
  editedAt: editedAt?.toISOString() ?? null,
  isDeleted: deletedAt !== null,
});

@Injectable()
export class MessagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionsService,
    private readonly realtime: RealtimeGateway,
  ) {}

  /** 会話の取得。新しい順に50件。before を渡すと、それより古い50件 */
  async list(
    userId: string,
    channelId: string,
    before?: string,
  ): Promise<MessagePage> {
    await this.permissions.requireChannelMember(userId, channelId);
    let older: Prisma.MessageWhereInput = {};
    if (before) {
      const last = await this.prisma.message.findFirst({
        where: { id: before, channelId },
        select: { id: true, createdAt: true },
      });
      if (!last) {
        throw new ApiError(404, "NOT_FOUND", "メッセージが見つかりません");
      }
      // 同じ時刻の投稿を飛ばさないよう、並び順と同じくIDまで比べる
      older = {
        OR: [
          { createdAt: { lt: last.createdAt } },
          { createdAt: last.createdAt, id: { lt: last.id } },
        ],
      };
    }
    // 続きがあるかを知るため、1件多く取る
    const rows = await this.prisma.message.findMany({
      where: { channelId, ...older },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: PAGE_SIZE + 1,
      select: columns,
    });
    return {
      messages: rows.slice(0, PAGE_SIZE).map(toMessage),
      hasMore: rows.length > PAGE_SIZE,
    };
  }

  async create(
    userId: string,
    channelId: string,
    { body }: MessageInput,
  ): Promise<Message> {
    const { workspaceId } = await this.permissions.requireChannelMember(
      userId,
      channelId,
    );
    const row = await this.prisma.message
      .create({ data: { channelId, authorId: userId, body }, select: columns })
      .catch((error: unknown) => {
        // 確認した直後に、チャンネルが削除された
        if (isForeignKeyViolation(error)) throw channelNotFound();
        throw error;
      });
    const message = toMessage(row);
    this.realtime.toChannel(channelId, "message:created", {
      workspaceId,
      message,
    });
    return message;
  }

  async update(
    userId: string,
    messageId: string,
    { body }: MessageInput,
  ): Promise<Message> {
    return this.change(userId, messageId, "message:updated", {
      body,
      editedAt: new Date(),
    });
  }

  /** 削除。行は残し、本文を消して印を付ける */
  async delete(userId: string, messageId: string): Promise<Message> {
    return this.change(userId, messageId, "message:deleted", {
      body: "",
      deletedAt: new Date(),
    });
  }

  /** 自分のメッセージを変え、参加者に知らせる。削除済みのものは変えられない */
  private async change(
    userId: string,
    messageId: string,
    event: "message:updated" | "message:deleted",
    data: Prisma.MessageUpdateInput,
  ): Promise<Message> {
    await this.permissions.requireMessageAuthor(userId, messageId);
    const { channel, ...row } = await this.prisma.message
      .update({
        // 編集と削除が同時でも、削除したものに本文が戻らないようにする
        where: { id: messageId, deletedAt: null },
        data,
        select: { ...columns, channel: { select: { workspaceId: true } } },
      })
      .catch((error: unknown) => {
        if (!isRecordNotFound(error)) throw error;
        throw new ApiError(
          409,
          "ALREADY_DELETED",
          "このメッセージは削除されています",
        );
      });
    const message = toMessage(row);
    this.realtime.toChannel(message.channelId, event, {
      workspaceId: channel.workspaceId,
      message,
    });
    return message;
  }
}
