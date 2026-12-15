import { Injectable } from "@nestjs/common";
import { ApiError } from "../common/api-error.js";
import type {
  BrowseChannel,
  ChannelMember,
  ChannelSummary,
} from "../common/api-types.js";
import {
  isForeignKeyViolation,
  isUniqueViolation,
} from "../common/prisma-errors.js";
import {
  channelNotFound,
  PermissionsService,
} from "../permissions/permissions.service.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { RealtimeGateway } from "../realtime/realtime.gateway.js";
import { StorageService } from "../storage/storage.service.js";
import type {
  CreateChannelInput,
  InviteToChannelInput,
} from "./channel-schema.js";
import { channelColumns, DmsService } from "./dms.service.js";

@Injectable()
export class ChannelsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionsService,
    private readonly realtime: RealtimeGateway,
    private readonly dms: DmsService,
    private readonly storage: StorageService,
  ) {}

  /** 参加中のチャンネルとDM。general を先頭に、残りは名前順。DMは最後に、相手の名前順 */
  async list(userId: string, workspaceId: string): Promise<ChannelSummary[]> {
    await this.permissions.requireMember(userId, workspaceId);
    const rows = await this.prisma.channel.findMany({
      where: { workspaceId, members: { some: { userId } } },
      orderBy: [{ isDefault: "desc" }, { name: "asc" }],
      select: channelColumns,
    });
    const all = await this.dms.describe(userId, rows);
    const partnerName = (dm: ChannelSummary) => dm.partner?.displayName ?? "";
    return [
      ...all.filter(({ type }) => type !== "DM"),
      ...all
        .filter(({ type }) => type === "DM")
        .sort((a, b) => partnerName(a).localeCompare(partnerName(b), "ja")),
    ];
  }

  /** パブリックチャンネルの一覧。プライベートは、参加者にもここでは見せない */
  async browse(userId: string, workspaceId: string): Promise<BrowseChannel[]> {
    await this.permissions.requireMember(userId, workspaceId);
    const channels = await this.prisma.channel.findMany({
      where: { workspaceId, type: "PUBLIC" },
      orderBy: [{ isDefault: "desc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        members: { where: { userId }, select: { userId: true } },
      },
    });
    return channels.map(({ members, ...channel }) => ({
      ...channel,
      joined: members.length > 0,
    }));
  }

  /** 作成。作った人は自動で参加する */
  async create(
    userId: string,
    workspaceId: string,
    { name, type }: CreateChannelInput,
  ): Promise<ChannelSummary> {
    await this.permissions.requireOwner(userId, workspaceId);
    let channel: ChannelSummary;
    try {
      const row = await this.prisma.channel.create({
        data: { workspaceId, name, type, members: { create: { userId } } },
        select: channelColumns,
      });
      [channel] = await this.dms.describe(userId, [row]);
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const message = "同じ名前のチャンネルがあります";
      throw new ApiError(409, "CHANNEL_NAME_TAKEN", message, {
        fields: { name: message },
      });
    }
    await this.realtime.syncUser(userId);
    this.realtime.toUser(userId, "channel:joined", { workspaceId });
    // プライベートチャンネルは、作ったことも知らせない
    if (type === "PUBLIC") {
      this.realtime.toWorkspace(workspaceId, "channel:created", {
        workspaceId,
      });
    }
    return channel;
  }

  /** 削除。中のデータも消える。添付のファイル本体は、削除が確定してから消す */
  async delete(userId: string, channelId: string): Promise<void> {
    const { workspaceId, type, isDefault } =
      await this.permissions.requireChannelOwner(userId, channelId);
    if (isDefault) {
      throw new ApiError(
        409,
        "CANNOT_DELETE_DEFAULT",
        "general は削除できません",
      );
    }
    const { count, storageKeys } = await this.prisma.$transaction(
      async (tx) => {
        const files = await tx.attachment.findMany({
          where: { channelId },
          select: { storageKey: true },
        });
        const { count } = await tx.channel.deleteMany({
          where: { id: channelId },
        });
        return { count, storageKeys: files.map(({ storageKey }) => storageKey) };
      },
    );
    if (count === 0) throw channelNotFound();
    await this.storage.remove(storageKeys);

    const data = { workspaceId, channelId };
    if (type === "PUBLIC") {
      this.realtime.toWorkspace(workspaceId, "channel:deleted", data);
    } else {
      this.realtime.toChannel(channelId, "channel:deleted", data);
    }
    this.realtime.closeChannel(channelId);
  }

  /** パブリックチャンネルに参加する。参加済みなら何もしない */
  async join(userId: string, channelId: string): Promise<ChannelSummary> {
    const { workspaceId, joined } = await this.permissions.requireVisibleChannel(
      userId,
      channelId,
    );
    if (!joined) await this.addMember(workspaceId, channelId, userId);
    const channel = await this.prisma.channel.findUnique({
      where: { id: channelId },
      select: channelColumns,
    });
    if (!channel) throw channelNotFound();
    return (await this.dms.describe(userId, [channel]))[0];
  }

  async members(userId: string, channelId: string): Promise<ChannelMember[]> {
    await this.permissions.requireChannelMember(userId, channelId);
    const members = await this.prisma.channelMember.findMany({
      where: { channelId },
      orderBy: [{ createdAt: "asc" }, { userId: "asc" }],
      select: {
        user: { select: { id: true, loginId: true, displayName: true } },
      },
    });
    return members.map(({ user }) => user);
  }

  /** プライベートチャンネルへの招待 */
  async invite(
    ownerId: string,
    channelId: string,
    { userId }: InviteToChannelInput,
  ): Promise<void> {
    const { workspaceId, type } = await this.permissions.requireChannelOwner(
      ownerId,
      channelId,
    );
    if (type !== "PRIVATE") {
      throw new ApiError(
        409,
        "NOT_PRIVATE",
        "パブリックチャンネルには、招待なしで参加できます",
      );
    }
    if (!(await this.addMember(workspaceId, channelId, userId))) {
      throw new ApiError(409, "ALREADY_MEMBER", "すでに参加しています");
    }
  }

  /** 参加を保存し、本人と参加者に知らせる。すでに参加していたら false */
  private async addMember(
    workspaceId: string,
    channelId: string,
    userId: string,
  ): Promise<boolean> {
    const added = await this.prisma
      .$transaction(async (tx) => {
        // 所属の行をロックし、同時に進むキックを待たせる。
        // 先にキックされていれば行がないため、参加だけが残ることはない
        const rows = await tx.$queryRaw<unknown[]>`
          SELECT 1 FROM "WorkspaceMember"
          WHERE "workspaceId" = ${workspaceId}::uuid AND "userId" = ${userId}::uuid
          FOR SHARE`;
        if (rows.length === 0) {
          throw new ApiError(404, "NOT_FOUND", "メンバーが見つかりません");
        }
        const { count } = await tx.channelMember.createMany({
          data: { channelId, userId },
          skipDuplicates: true,
        });
        return count > 0;
      })
      .catch((error: unknown) => {
        // 確認した直後に、チャンネルが削除された
        if (isForeignKeyViolation(error)) throw channelNotFound();
        throw error;
      });
    if (!added) return false;
    await this.realtime.syncUser(userId);
    this.realtime.toUser(userId, "channel:joined", { workspaceId });
    this.realtime.toChannel(channelId, "channel:members-changed", {
      workspaceId,
      channelId,
    });
    return true;
  }
}
