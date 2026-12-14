import { Injectable } from "@nestjs/common";
import { ApiError } from "../common/api-error.js";
import type { Message, MessagePage, ThreadPage } from "../common/api-types.js";
import {
  isForeignKeyViolation,
  isRecordNotFound,
} from "../common/prisma-errors.js";
import type { Prisma } from "../generated/prisma/client.js";
import {
  channelNotFound,
  messageNotFound,
  PermissionsService,
} from "../permissions/permissions.service.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { RealtimeGateway } from "../realtime/realtime.gateway.js";
import type {
  CreateMessageInput,
  UpdateMessageInput,
} from "./message-schema.js";

const PAGE_SIZE = 50;

const columns = {
  id: true,
  channelId: true,
  author: { select: { id: true, loginId: true, displayName: true } },
  body: true,
  createdAt: true,
  editedAt: true,
  deletedAt: true,
  parentId: true,
  revision: true,
  _count: { select: { replies: { where: { deletedAt: null } } } },
} as const;

type Row = Prisma.MessageGetPayload<{ select: typeof columns }>;

const toMessage = ({
  createdAt,
  editedAt,
  deletedAt,
  _count,
  ...message
}: Row): Message => ({
  ...message,
  createdAt: createdAt.toISOString(),
  editedAt: editedAt?.toISOString() ?? null,
  isDeleted: deletedAt !== null,
  replyCount: _count.replies,
});

/**
 * 返信の増減を、元のメッセージに反映する。返信を変えた後に、同じトランザクションの中で呼ぶ。
 * 変更番号を増やすと行がロックされ、同時の変更は順番待ちになるため、番号が大きいほど件数も新しい。
 */
const touchParent = (tx: Prisma.TransactionClient, id: string): Promise<Row> =>
  tx.message.update({
    where: { id },
    data: { revision: { increment: 1 } },
    select: columns,
  });

@Injectable()
export class MessagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionsService,
    private readonly realtime: RealtimeGateway,
  ) {}

  /** 会話の取得。新しい順に50件。before を渡すと、それより古い50件。返信は含めない */
  async list(
    userId: string,
    channelId: string,
    before?: string,
  ): Promise<MessagePage> {
    await this.permissions.requireChannelMember(userId, channelId);
    return this.page({ channelId, parentId: null }, before);
  }

  /** スレッドの取得。元のメッセージと、返信を新しい順に50件 */
  async replies(
    userId: string,
    messageId: string,
    before?: string,
  ): Promise<ThreadPage> {
    await this.permissions.requireMessageReader(userId, messageId);
    const parent = await this.prisma.message.findFirst({
      where: { id: messageId, parentId: null },
      select: columns,
    });
    if (!parent) throw messageNotFound();
    const page = await this.page({ parentId: messageId }, before);
    return { ...page, parent: toMessage(parent) };
  }

  /** scope に合うメッセージを、新しい順に50件 */
  private async page(
    scope: Prisma.MessageWhereInput,
    before?: string,
  ): Promise<MessagePage> {
    let older: Prisma.MessageWhereInput = {};
    if (before) {
      const last = await this.prisma.message.findFirst({
        where: { ...scope, id: before },
        select: { id: true, createdAt: true },
      });
      if (!last) throw messageNotFound();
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
      where: { ...scope, ...older },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: PAGE_SIZE + 1,
      select: columns,
    });
    return {
      messages: rows.slice(0, PAGE_SIZE).map(toMessage),
      hasMore: rows.length > PAGE_SIZE,
    };
  }

  /** 送信。parentId があれば返信で、元のメッセージの件数も変わる */
  async create(
    userId: string,
    channelId: string,
    { body, parentId }: CreateMessageInput,
  ): Promise<Message> {
    const { workspaceId } = await this.permissions.requireSender(
      userId,
      channelId,
    );
    if (parentId) await this.requireThread(channelId, parentId);
    const { row, parent } = await this.prisma
      .$transaction(async (tx) => {
        const row = await tx.message.create({
          data: { channelId, authorId: userId, body, parentId },
          select: columns,
        });
        return { row, parent: parentId && (await touchParent(tx, parentId)) };
      })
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
    if (parent) this.notifyParent(workspaceId, parent);
    return message;
  }

  async update(
    userId: string,
    messageId: string,
    { body }: UpdateMessageInput,
  ): Promise<Message> {
    return this.change(userId, messageId, "message:updated", {
      body,
      editedAt: new Date(),
    });
  }

  /** 削除。行は残し、本文を消して印を付ける。返信も残す */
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
    const { row, workspaceId, parent } = await this.prisma
      .$transaction(async (tx) => {
        const { channel, ...row } = await tx.message.update({
          // 編集と削除が同時でも、削除したものに本文が戻らないようにする
          where: { id: messageId, deletedAt: null },
          data: { ...data, revision: { increment: 1 } },
          select: { ...columns, channel: { select: { workspaceId: true } } },
        });
        // 返信を削除すると、元のメッセージの件数が減る
        const parent =
          row.deletedAt && row.parentId
            ? await touchParent(tx, row.parentId)
            : null;
        return { row, workspaceId: channel.workspaceId, parent };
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
    this.realtime.toChannel(message.channelId, event, { workspaceId, message });
    if (parent) this.notifyParent(workspaceId, parent);
    return message;
  }

  /** 返信できる相手か。同じチャンネルの、返信ではないメッセージに限る。削除済みでもよい */
  private async requireThread(
    channelId: string,
    parentId: string,
  ): Promise<void> {
    const parent = await this.prisma.message.findFirst({
      where: { id: parentId, channelId },
      select: { parentId: true },
    });
    if (!parent) throw messageNotFound();
    if (parent.parentId) {
      throw new ApiError(
        409,
        "CANNOT_REPLY_TO_REPLY",
        "返信に対して、さらに返信することはできません",
      );
    }
  }

  /** 返信の件数が変わったことを、参加者に知らせる */
  private notifyParent(workspaceId: string, parent: Row): void {
    this.realtime.toChannel(parent.channelId, "message:updated", {
      workspaceId,
      message: toMessage(parent),
    });
  }
}
