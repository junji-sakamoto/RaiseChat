import { Injectable } from "@nestjs/common";
import { ApiError } from "../common/api-error.js";
import type { ChannelSummary } from "../common/api-types.js";
import type { Prisma } from "../generated/prisma/client.js";
import { PermissionsService } from "../permissions/permissions.service.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { RealtimeGateway } from "../realtime/realtime.gateway.js";
import type { OpenDmInput } from "./channel-schema.js";
import { UnreadService } from "./unread.service.js";

/** チャンネルの概要を作るのに必要な列 */
export const channelColumns = {
  id: true,
  name: true,
  type: true,
  isDefault: true,
  dmKey: true,
} as const;

type Row = Prisma.ChannelGetPayload<{ select: typeof channelColumns }>;

/** DMを、参加者が2人のチャンネルとして扱う(docs/04-database.md の3) */
@Injectable()
export class DmsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionsService,
    private readonly realtime: RealtimeGateway,
    private readonly unread: UnreadService,
  ) {}

  /** DMを開く。なければ作り、キックで外れていた人がいれば参加し直す */
  async open(
    userId: string,
    workspaceId: string,
    { userId: partnerId }: OpenDmInput,
  ): Promise<ChannelSummary> {
    await this.permissions.requireMember(userId, workspaceId);
    if (partnerId === userId) {
      throw new ApiError(409, "CANNOT_DM_SELF", "自分とのDMは開けません");
    }
    const pair = [userId, partnerId].sort();
    const dmKey = pair.join(":");
    const { channel, changed } = await this.prisma.$transaction(async (tx) => {
      // 2人の所属の行をロックし、同時に進むキックを待たせる。参加だけが残ることを防ぐ。
      // 互いに同時に開いても待ち合わせが起きないよう、ロックはIDの順に取る
      const rows = await tx.$queryRaw<unknown[]>`
        SELECT 1 FROM "WorkspaceMember"
        WHERE "workspaceId" = ${workspaceId}::uuid
          AND "userId" IN (${pair[0]}::uuid, ${pair[1]}::uuid)
        ORDER BY "userId"
        FOR SHARE`;
      if (rows.length < 2) {
        throw new ApiError(404, "NOT_FOUND", "メンバーが見つかりません");
      }
      // 同時に開いても、dmKey の重複不可により、作られるのは1つだけ
      await tx.channel.createMany({
        data: { workspaceId, type: "DM", dmKey },
        skipDuplicates: true,
      });
      const channel = await tx.channel.findUniqueOrThrow({
        where: { workspaceId_dmKey: { workspaceId, dmKey } },
        select: channelColumns,
      });
      const { count } = await tx.channelMember.createMany({
        data: pair.map((id) => ({ channelId: channel.id, userId: id })),
        skipDuplicates: true,
      });
      return { channel, changed: count > 0 };
    });
    if (changed) {
      for (const id of pair) {
        await this.realtime.syncUser(id);
        this.realtime.toUser(id, "channel:joined", { workspaceId });
      }
    }
    return (await this.describe(userId, [channel]))[0];
  }

  /** チャンネルの概要に、未読の件数とDMの相手を付ける。キックされた相手の名前も、会話を読めるように残す */
  async describe(userId: string, rows: Row[]): Promise<ChannelSummary[]> {
    const partnerIds = new Map(
      rows.flatMap(({ id, dmKey }) => {
        const partnerId = dmKey?.split(":").find((key) => key !== userId);
        return partnerId ? [[id, partnerId]] : [];
      }),
    );
    const partners =
      partnerIds.size === 0
        ? []
        : await this.prisma.user.findMany({
            where: { id: { in: [...partnerIds.values()] } },
            select: {
              id: true,
              loginId: true,
              displayName: true,
              channelMembers: {
                where: { channelId: { in: [...partnerIds.keys()] } },
                select: { channelId: true },
              },
            },
          });
    const countsOf = await this.unread.counts(
      userId,
      rows.map(({ id }) => id),
    );
    return rows.map(({ id, name, type, isDefault }) => {
      const channel = { id, name, type, isDefault, ...countsOf(id) };
      const found = partners.find((user) => user.id === partnerIds.get(id));
      if (!found) return { ...channel, partner: null };
      const { channelMembers, ...partner } = found;
      const isActive = channelMembers.some((m) => m.channelId === id);
      return { ...channel, partner: { ...partner, isActive } };
    });
  }
}
