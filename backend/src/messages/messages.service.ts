import { Injectable } from "@nestjs/common";
import { attachmentColumns } from "../attachments/attachments.service.js";
import { ApiError } from "../common/api-error.js";
import type {
  Message,
  MessagePage,
  Reaction,
  ThreadPage,
} from "../common/api-types.js";
import {
  isForeignKeyViolation,
  isRecordNotFound,
} from "../common/prisma-errors.js";
import { toUserSummary, userColumns } from "../common/user-summary.js";
import type { Prisma } from "../generated/prisma/client.js";
import {
  channelNotFound,
  messageNotFound,
  PermissionsService,
} from "../permissions/permissions.service.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { RealtimeGateway } from "../realtime/realtime.gateway.js";
import { StorageService } from "../storage/storage.service.js";
import { mentionedLoginIds } from "./mentions.js";
import type {
  CreateMessageInput,
  UpdateMessageInput,
} from "./message-schema.js";

const PAGE_SIZE = 50;

const columns = {
  id: true,
  channelId: true,
  author: { select: userColumns },
  body: true,
  createdAt: true,
  editedAt: true,
  deletedAt: true,
  parentId: true,
  revision: true,
  _count: { select: { replies: { where: { deletedAt: null } } } },
  reactions: {
    orderBy: [{ createdAt: "asc" }, { userId: "asc" }],
    select: { emoji: true, user: { select: { id: true, displayName: true } } },
  },
  mentions: {
    orderBy: { userId: "asc" },
    select: { user: { select: { id: true, loginId: true, displayName: true } } },
  },
  attachments: {
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: attachmentColumns,
  },
} satisfies Prisma.MessageSelect;

type Row = Prisma.MessageGetPayload<{ select: typeof columns }>;

/** 押された順の行を、絵文字ごとにまとめる */
function groupReactions(rows: Row["reactions"]): Reaction[] {
  const groups = new Map<string, Reaction["users"]>();
  for (const { emoji, user } of rows) {
    const users = groups.get(emoji);
    if (users) users.push(user);
    else groups.set(emoji, [user]);
  }
  return [...groups].map(([emoji, users]) => ({ emoji, users }));
}

const toMessage = ({
  author,
  createdAt,
  editedAt,
  deletedAt,
  _count,
  reactions,
  mentions,
  ...message
}: Row): Message => ({
  ...message,
  author: toUserSummary(author),
  createdAt: createdAt.toISOString(),
  editedAt: editedAt?.toISOString() ?? null,
  isDeleted: deletedAt !== null,
  replyCount: _count.replies,
  reactions: groupReactions(reactions),
  mentions: mentions.map(({ user }) => user),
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

/** 本文に書かれた相手のうち、チャンネルの参加者だけを選ぶ */
async function findMentioned(
  tx: Prisma.TransactionClient,
  channelId: string,
  body: string,
): Promise<string[]> {
  const loginIds = mentionedLoginIds(body);
  if (loginIds.length === 0) return [];
  const members = await tx.channelMember.findMany({
    where: { channelId, user: { loginId: { in: loginIds } } },
    select: { userId: true },
  });
  return members.map(({ userId }) => userId);
}

/**
 * 先にアップロードしたファイルを、送信するメッセージに結び付ける。
 * 自分がこのチャンネルでアップロードし、まだ送っていないものだけ。1つでも違えば、送信ごと取り消す
 */
async function attach(
  tx: Prisma.TransactionClient,
  input: {
    messageId: string;
    channelId: string;
    userId: string;
    attachmentIds: string[];
  },
): Promise<void> {
  const { messageId, channelId, userId, attachmentIds } = input;
  if (attachmentIds.length === 0) return;
  const { count } = await tx.attachment.updateMany({
    where: {
      id: { in: attachmentIds },
      channelId,
      uploaderId: userId,
      messageId: null,
    },
    data: { messageId },
  });
  if (count !== attachmentIds.length) {
    throw new ApiError(
      400,
      "INVALID_ATTACHMENT",
      "添付ファイルが見つかりません。選び直してください",
    );
  }
}

/**
 * 部分一致で、記号を記号そのものとして探すための変換。
 * Prisma の contains は % (何文字でも) と _ (任意の1文字) をそのまま使うため、前に \ を付ける
 */
const escapeLike = (text: string): string =>
  text.replace(/[\\%_]/g, (char) => `\\${char}`);

/** 保存するメンション。自分で自分を呼んだものは、最初から既読にする */
const newMention = (userId: string, authorId: string) => ({
  userId,
  readAt: userId === authorId ? new Date() : null,
});

@Injectable()
export class MessagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionsService,
    private readonly realtime: RealtimeGateway,
    private readonly storage: StorageService,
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

  /**
   * 検索(要件 M-9)。本文の部分一致で、自分が参加しているチャンネルとDMだけを対象にする。
   * 返信も含め、削除済みは除く。新しい順に50件
   */
  async search(
    userId: string,
    workspaceId: string,
    q: string,
  ): Promise<MessagePage> {
    await this.permissions.requireMember(userId, workspaceId);
    // 続きがあるかを知るため、1件多く取る
    const rows = await this.prisma.message.findMany({
      where: {
        // 参加の行だけを信じず、ワークスペースの所属も見る(requireMember で確認済み)
        channel: { workspaceId, members: { some: { userId } } },
        deletedAt: null,
        // 英字の大文字と小文字は区別しない
        body: { contains: escapeLike(q), mode: "insensitive" },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: PAGE_SIZE + 1,
      select: columns,
    });
    return {
      messages: rows.slice(0, PAGE_SIZE).map(toMessage),
      hasMore: rows.length > PAGE_SIZE,
    };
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
    { body, parentId, attachmentIds }: CreateMessageInput,
  ): Promise<Message> {
    const { workspaceId } = await this.permissions.requireSender(
      userId,
      channelId,
    );
    if (parentId) await this.requireThread(channelId, parentId);
    const { row, parent } = await this.prisma
      .$transaction(async (tx) => {
        const mentioned = await findMentioned(tx, channelId, body);
        const { id } = await tx.message.create({
          data: {
            channelId,
            authorId: userId,
            body,
            parentId,
            mentions: {
              create: mentioned.map((id) => newMention(id, userId)),
            },
          },
          select: { id: true },
        });
        await attach(tx, { messageId: id, channelId, userId, attachmentIds });
        const row = await tx.message.findUniqueOrThrow({
          where: { id },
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
    this.notifyUnread(
      workspaceId,
      message.mentions.map(({ id }) => id).filter((id) => id !== userId),
    );
    return message;
  }

  async update(
    userId: string,
    messageId: string,
    { body }: UpdateMessageInput,
  ): Promise<Message> {
    await this.permissions.requireMessageAuthor(userId, messageId);
    return this.change(
      messageId,
      "message:updated",
      { body, editedAt: new Date() },
      async (tx, channelId) => {
        const mentioned = await findMentioned(tx, channelId, body);
        const before = await tx.mention.findMany({
          where: { messageId },
          select: { userId: true, readAt: true },
        });
        await tx.mention.deleteMany({
          where: { messageId, userId: { notIn: mentioned } },
        });
        // すでに宛先だった人の行は変えず、既読を保つ
        await tx.mention.createMany({
          data: mentioned.map((id) => ({
            messageId,
            ...newMention(id, userId),
          })),
          skipDuplicates: true,
        });
        const added = mentioned.filter(
          (id) => id !== userId && !before.some((row) => row.userId === id),
        );
        const removed = before
          .filter((row) => !row.readAt && !mentioned.includes(row.userId))
          .map((row) => row.userId);
        return [...added, ...removed];
      },
    );
  }

  /**
   * 削除。行は残し、本文を消して印を付ける。返信は残し、リアクション、メンション、添付は消す。
   * 添付のファイル本体は、データベースの変更が確定してから消す
   */
  async delete(userId: string, messageId: string): Promise<Message> {
    await this.permissions.requireMessageAuthor(userId, messageId);
    let storageKeys: string[] = [];
    const message = await this.change(
      messageId,
      "message:deleted",
      { body: "", deletedAt: new Date() },
      async (tx) => {
        await tx.reaction.deleteMany({ where: { messageId } });
        await tx.mention.deleteMany({ where: { messageId } });
        const files = await tx.attachment.findMany({
          where: { messageId },
          select: { storageKey: true },
        });
        await tx.attachment.deleteMany({ where: { messageId } });
        storageKeys = files.map(({ storageKey }) => storageKey);
        // 画面は、削除の配信を受けたときにも件数を取り直す
        return [];
      },
    );
    await this.storage.remove(storageKeys);
    return message;
  }

  /** リアクションを付ける。すでに付いていれば何もしない */
  async react(
    userId: string,
    messageId: string,
    emoji: string,
  ): Promise<Message> {
    await this.permissions.requireMessageReader(userId, messageId);
    return this.change(messageId, "message:updated", {}, async (tx) => {
      const { count } = await tx.reaction.createMany({
        data: { messageId, userId, emoji },
        skipDuplicates: true,
      });
      return count > 0 ? [] : null;
    });
  }

  /** 自分のリアクションを外す。付いていなければ何もしない */
  async unreact(
    userId: string,
    messageId: string,
    emoji: string,
  ): Promise<Message> {
    await this.permissions.requireMessageReader(userId, messageId);
    return this.change(messageId, "message:updated", {}, async (tx) => {
      const { count } = await tx.reaction.deleteMany({
        where: { messageId, userId, emoji },
      });
      return count > 0 ? [] : null;
    });
  }

  /**
   * メッセージを変え、参加者に知らせる。権限は、呼ぶ前に確かめる。削除済みのものは変えられない。
   * 先に変更番号を増やして行をロックし、同時の変更を順番待ちにしてから apply を行う。
   * apply は、未読のメンションが増減した人のIDを返す。null なら、変化がなかったとして配信しない。
   */
  private async change(
    messageId: string,
    event: "message:updated" | "message:deleted",
    data: Prisma.MessageUpdateInput,
    apply: (
      tx: Prisma.TransactionClient,
      channelId: string,
    ) => Promise<string[] | null>,
  ): Promise<Message> {
    const { row, workspaceId, parent, unreadChanged } = await this.prisma
      .$transaction(async (tx) => {
        const { channelId, channel } = await tx.message.update({
          // 編集と削除が同時でも、削除したものに本文が戻らないようにする
          where: { id: messageId, deletedAt: null },
          data: { ...data, revision: { increment: 1 } },
          select: { channelId: true, channel: { select: { workspaceId: true } } },
        });
        const unreadChanged = await apply(tx, channelId);
        const row = await tx.message.findUniqueOrThrow({
          where: { id: messageId },
          select: columns,
        });
        // 返信を削除すると、元のメッセージの件数が減る
        const parent =
          row.deletedAt && row.parentId
            ? await touchParent(tx, row.parentId)
            : null;
        return {
          row,
          workspaceId: channel.workspaceId,
          parent,
          unreadChanged,
        };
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
    if (!unreadChanged) return message;
    this.realtime.toChannel(message.channelId, event, { workspaceId, message });
    if (parent) this.notifyParent(workspaceId, parent);
    this.notifyUnread(workspaceId, unreadChanged);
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

  /** 未読のメンションが増減したことを、その人に知らせる */
  private notifyUnread(workspaceId: string, userIds: string[]): void {
    for (const id of userIds) {
      this.realtime.toUser(id, "unread:changed", { workspaceId });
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
