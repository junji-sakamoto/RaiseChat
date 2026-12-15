import { Injectable } from "@nestjs/common";
import { ApiError } from "../common/api-error.js";
import type { ChannelType } from "../generated/prisma/enums.js";
import { PrismaService } from "../prisma/prisma.service.js";

export const workspaceNotFound = () =>
  new ApiError(404, "NOT_FOUND", "ワークスペースが見つかりません");

export const channelNotFound = () =>
  new ApiError(404, "NOT_FOUND", "チャンネルが見つかりません");

export const messageNotFound = () =>
  new ApiError(404, "NOT_FOUND", "メッセージが見つかりません");

const forbidden = () =>
  new ApiError(403, "FORBIDDEN", "この操作を行う権限がありません");

type VisibleChannel = {
  workspaceId: string;
  type: ChannelType;
  isDefault: boolean;
  /** 自分が参加しているか */
  joined: boolean;
  isOwner: boolean;
};

/**
 * 権限の確認。すべてのAPIがここを使う。
 * 所属は毎回データベースで確かめる。覚えておくと、キックした人を通してしまうため。
 */
@Injectable()
export class PermissionsService {
  constructor(private readonly prisma: PrismaService) {}

  /** メンバーか。メンバーでない人には、ワークスペースがあることも知らせない */
  async requireMember(
    userId: string,
    workspaceId: string,
  ): Promise<{ ownerId: string }> {
    const workspace = await this.prisma.workspace.findFirst({
      where: { id: workspaceId, members: { some: { userId } } },
      select: { ownerId: true },
    });
    if (!workspace) throw workspaceNotFound();
    return workspace;
  }

  async requireOwner(userId: string, workspaceId: string): Promise<void> {
    const { ownerId } = await this.requireMember(userId, workspaceId);
    if (ownerId !== userId) throw forbidden();
  }

  /**
   * 存在を知ってよいチャンネルか。メンバーなら、パブリックと、参加しているものだけ。
   * それ以外は、存在しないときと同じ返事をする。他人のDMは、オーナーにも知らせない。
   */
  async requireVisibleChannel(
    userId: string,
    channelId: string,
  ): Promise<VisibleChannel> {
    const channel = await this.prisma.channel.findFirst({
      // 参加の行だけを信じず、ワークスペースの所属も必ず見る
      where: { id: channelId, workspace: { members: { some: { userId } } } },
      select: {
        workspaceId: true,
        type: true,
        isDefault: true,
        members: { where: { userId }, select: { userId: true } },
        workspace: { select: { ownerId: true } },
      },
    });
    if (!channel) throw channelNotFound();
    const { members, workspace, ...rest } = channel;
    const joined = members.length > 0;
    if (rest.type !== "PUBLIC" && !joined) throw channelNotFound();
    return { ...rest, joined, isOwner: workspace.ownerId === userId };
  }

  /** 参加者か。会話の中身を扱うAPIで使う */
  async requireChannelMember(
    userId: string,
    channelId: string,
  ): Promise<VisibleChannel> {
    const channel = await this.requireVisibleChannel(userId, channelId);
    if (!channel.joined) {
      throw new ApiError(403, "NOT_JOINED", "チャンネルに参加してください");
    }
    return channel;
  }

  /** 送信できるか。DMの相手がキックされると、残った人は読めるが送れない */
  async requireSender(
    userId: string,
    channelId: string,
  ): Promise<VisibleChannel> {
    const channel = await this.requireChannelMember(userId, channelId);
    if (channel.type === "DM") {
      const partner = await this.prisma.channelMember.findFirst({
        where: { channelId, userId: { not: userId } },
        select: { userId: true },
      });
      if (!partner) {
        throw new ApiError(
          409,
          "PARTNER_LEFT",
          "相手がこのワークスペースにいないため、送信できません",
        );
      }
    }
    return channel;
  }

  /** メッセージを読める人か。参加していない人には、メッセージがあることも知らせない */
  async requireMessageReader(
    userId: string,
    messageId: string,
  ): Promise<{ authorId: string; channelId: string }> {
    const message = await this.prisma.message.findFirst({
      where: {
        id: messageId,
        channel: {
          members: { some: { userId } },
          workspace: { members: { some: { userId } } },
        },
      },
      select: { authorId: true, channelId: true },
    });
    if (!message) throw messageNotFound();
    return message;
  }

  /**
   * 添付ファイルを開けるか。送信前のものはアップロードした本人だけ、
   * 送信後のものは、そのメッセージを読める人だけ。それ以外には、存在も知らせない。
   */
  async requireAttachmentReader(
    userId: string,
    attachmentId: string,
  ): Promise<{ storageKey: string; fileName: string; mimeType: string }> {
    const attachment = await this.prisma.attachment.findFirst({
      where: {
        id: attachmentId,
        OR: [
          { messageId: null, uploaderId: userId },
          {
            message: {
              deletedAt: null,
              channel: {
                members: { some: { userId } },
                workspace: { members: { some: { userId } } },
              },
            },
          },
        ],
      },
      select: { storageKey: true, fileName: true, mimeType: true },
    });
    if (!attachment) {
      throw new ApiError(404, "NOT_FOUND", "ファイルが見つかりません");
    }
    return attachment;
  }

  /**
   * アバターを見てよいか。本人と、同じワークスペースのメンバーだけ。
   * それ以外とアバターがない人は、どちらも同じ404を返す
   */
  async requireAvatarViewer(
    viewerId: string,
    userId: string,
  ): Promise<{ avatarKey: string }> {
    const user = await this.prisma.user.findFirst({
      where: {
        id: userId,
        avatarKey: { not: null },
        OR: [
          { id: viewerId },
          {
            workspaceMembers: {
              some: { workspace: { members: { some: { userId: viewerId } } } },
            },
          },
        ],
      },
      select: { avatarKey: true },
    });
    if (!user?.avatarKey) {
      throw new ApiError(404, "NOT_FOUND", "画像が見つかりません");
    }
    return { avatarKey: user.avatarKey };
  }

  /** 自分のメッセージか。他人のメッセージは、オーナーでも編集や削除ができない */
  async requireMessageAuthor(userId: string, messageId: string): Promise<void> {
    const { authorId } = await this.requireMessageReader(userId, messageId);
    if (authorId !== userId) throw forbidden();
  }

  /** チャンネルを管理できるか。DMは、オーナーでも管理できない */
  async requireChannelOwner(
    userId: string,
    channelId: string,
  ): Promise<VisibleChannel> {
    const channel = await this.requireVisibleChannel(userId, channelId);
    if (!channel.isOwner || channel.type === "DM") throw forbidden();
    return channel;
  }
}
