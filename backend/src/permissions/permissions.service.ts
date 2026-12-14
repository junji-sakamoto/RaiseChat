import { Injectable } from "@nestjs/common";
import { ApiError } from "../common/api-error.js";
import { PrismaService } from "../prisma/prisma.service.js";

export const workspaceNotFound = () =>
  new ApiError(404, "NOT_FOUND", "ワークスペースが見つかりません");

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
    if (ownerId !== userId) {
      throw new ApiError(403, "FORBIDDEN", "この操作を行う権限がありません");
    }
  }
}
