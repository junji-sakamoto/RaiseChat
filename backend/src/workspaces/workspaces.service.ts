import { Injectable } from "@nestjs/common";
import { ApiError } from "../common/api-error.js";
import type {
  ChannelSummary,
  WorkspaceMember,
  WorkspaceSummary,
} from "../common/api-types.js";
import { isUniqueViolation } from "../common/prisma-errors.js";
import { PermissionsService } from "../permissions/permissions.service.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { RealtimeGateway } from "../realtime/realtime.gateway.js";
import type {
  CreateWorkspaceInput,
  InviteMemberInput,
} from "./workspace-schema.js";

@Injectable()
export class WorkspacesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionsService,
    private readonly realtime: RealtimeGateway,
  ) {}

  /** 所属先の一覧。古い順 */
  async list(userId: string): Promise<WorkspaceSummary[]> {
    const workspaces = await this.prisma.workspace.findMany({
      where: { members: { some: { userId } } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true, name: true, ownerId: true },
    });
    return workspaces.map(({ ownerId, ...workspace }) => ({
      ...workspace,
      isOwner: ownerId === userId,
    }));
  }

  /** 作成。作った人の所属、general、その参加も、まとめて保存する */
  async create(
    userId: string,
    { name }: CreateWorkspaceInput,
  ): Promise<WorkspaceSummary> {
    const workspace = await this.prisma.workspace.create({
      data: {
        name,
        ownerId: userId,
        members: { create: { userId } },
        channels: {
          create: {
            type: "PUBLIC",
            name: "general",
            isDefault: true,
            members: { create: { userId } },
          },
        },
      },
      select: { id: true, name: true },
    });
    await this.realtime.syncUser(userId);
    // 同じ人が別のタブや端末で開いている画面にも伝える
    this.realtime.toUser(userId, "workspace:joined", {
      workspaceId: workspace.id,
    });
    return { ...workspace, isOwner: true };
  }

  async members(
    userId: string,
    workspaceId: string,
  ): Promise<WorkspaceMember[]> {
    const { ownerId } = await this.permissions.requireMember(
      userId,
      workspaceId,
    );
    const members = await this.prisma.workspaceMember.findMany({
      where: { workspaceId },
      orderBy: [{ createdAt: "asc" }, { userId: "asc" }],
      select: {
        user: {
          select: {
            id: true,
            loginId: true,
            displayName: true,
            statusEmoji: true,
            statusText: true,
          },
        },
      },
    });
    return members.map(({ user }) => ({
      ...user,
      isOwner: user.id === ownerId,
    }));
  }

  /** 招待。相手はすぐにメンバーになり、general にも参加する */
  async invite(
    ownerId: string,
    workspaceId: string,
    { loginId }: InviteMemberInput,
  ): Promise<{ id: string }> {
    await this.permissions.requireOwner(ownerId, workspaceId);
    const user = await this.prisma.user.findUnique({
      where: { loginId },
      select: { id: true },
    });
    if (!user) {
      const message = "このIDのユーザーは見つかりません";
      throw new ApiError(404, "USER_NOT_FOUND", message, {
        fields: { loginId: message },
      });
    }
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.workspaceMember.create({
          data: { workspaceId, userId: user.id },
        });
        const general = await tx.channel.findFirstOrThrow({
          where: { workspaceId, isDefault: true },
          select: { id: true },
        });
        await tx.channelMember.create({
          data: { channelId: general.id, userId: user.id },
        });
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const message = "すでにメンバーです";
      throw new ApiError(409, "ALREADY_MEMBER", message, {
        fields: { loginId: message },
      });
    }
    await this.realtime.syncUser(user.id);
    this.realtime.toUser(user.id, "workspace:joined", { workspaceId });
    this.realtime.toWorkspace(workspaceId, "workspace:members-changed", {
      workspaceId,
    });
    return user;
  }

  /** キック。過去の発言は残し、所属とチャンネルの参加だけを消す */
  async kick(
    ownerId: string,
    workspaceId: string,
    userId: string,
  ): Promise<void> {
    await this.permissions.requireOwner(ownerId, workspaceId);
    if (userId === ownerId) {
      throw new ApiError(
        409,
        "CANNOT_KICK_OWNER",
        "オーナー自身はキックできません",
      );
    }
    await this.prisma.$transaction(async (tx) => {
      // 先に所属を消す。同時に進むチャンネルへの参加は所属の行をロックするため、
      // その終わりを待ってから、次の行で参加も残さず消せる
      const { count } = await tx.workspaceMember.deleteMany({
        where: { workspaceId, userId },
      });
      if (count === 0) {
        throw new ApiError(404, "NOT_FOUND", "メンバーが見つかりません");
      }
      await tx.channelMember.deleteMany({
        where: { userId, channel: { workspaceId } },
      });
    });
    // 知らせる前に部屋から外し、この後の配信が届かないようにする
    await this.realtime.syncUser(userId);
    this.realtime.toUser(userId, "workspace:removed", { workspaceId });
    this.realtime.toWorkspace(workspaceId, "workspace:members-changed", {
      workspaceId,
    });
  }

  /** 参加中のチャンネル。general を先頭に、残りは名前順 */
  async channels(
    userId: string,
    workspaceId: string,
  ): Promise<ChannelSummary[]> {
    await this.permissions.requireMember(userId, workspaceId);
    return this.prisma.channel.findMany({
      where: { workspaceId, members: { some: { userId } } },
      orderBy: [{ isDefault: "desc" }, { name: "asc" }],
      select: { id: true, name: true, type: true, isDefault: true },
    });
  }
}
