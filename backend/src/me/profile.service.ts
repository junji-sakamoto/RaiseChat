import { randomUUID } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { detectFileType, type FileType } from "../attachments/file-type.js";
import { SessionService } from "../auth/session.service.js";
import { ApiError } from "../common/api-error.js";
import type { Me } from "../common/api-types.js";
import { toUserSummary, userColumns } from "../common/user-summary.js";
import { PermissionsService } from "../permissions/permissions.service.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { RealtimeGateway } from "../realtime/realtime.gateway.js";
import { StorageService } from "../storage/storage.service.js";
import type { UpdateProfileInput } from "./profile-schema.js";

// frontend/src/profile/profile-schema.ts にも同じ上限がある。変えたら両方を直す
/** アバターの大きさの上限(要件 A-4) */
export const AVATAR_MAX_SIZE = 5 * 1024 * 1024;

/** アバターにできる種類と、保存場所の名前に付ける拡張子 */
const AVATAR_TYPES: Partial<Record<FileType, string>> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "image/webp": "webp",
};

/** 保存場所の名前の拡張子から、種類を戻す。表には種類を保存していないため */
const typeOf = (avatarKey: string): string =>
  Object.entries(AVATAR_TYPES).find(([, extension]) =>
    avatarKey.endsWith(`.${extension}`),
  )?.[0] ?? "application/octet-stream";

/** 受け取ったファイル。multerが作る形のうち、使うところだけ */
export type AvatarFile = { buffer: Buffer };

@Injectable()
export class ProfileService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionsService,
    private readonly storage: StorageService,
    private readonly sessions: SessionService,
    private readonly realtime: RealtimeGateway,
  ) {}

  /** 表示名とステータスの変更 */
  async update(userId: string, input: UpdateProfileInput): Promise<Me> {
    await this.prisma.user.update({ where: { id: userId }, data: input });
    return this.publish(userId);
  }

  /** アバターを置く、置き換える。新しいファイルを保存して表を変えた後で、古いファイルを消す */
  async setAvatar(userId: string, file: AvatarFile | undefined): Promise<Me> {
    if (!file) {
      throw new ApiError(400, "INVALID_INPUT", "画像を選んでください");
    }
    const type = detectFileType(file.buffer);
    const extension = type && AVATAR_TYPES[type];
    if (!type || !extension) {
      throw new ApiError(
        400,
        "UNSUPPORTED_FILE",
        "画像(JPEG、PNG、GIF、WebP)を選んでください",
      );
    }
    if (file.buffer.length > AVATAR_MAX_SIZE) {
      throw new ApiError(413, "FILE_TOO_LARGE", "アバターは5MBまでです");
    }

    const avatarKey = `avatars/${userId}/${randomUUID()}.${extension}`;
    await this.storage.save(avatarKey, file.buffer, type);
    let previous: string | null;
    try {
      previous = await this.replaceAvatar(userId, avatarKey);
    } catch (error) {
      await this.storage.remove([avatarKey]);
      throw error;
    }
    if (previous) await this.storage.remove([previous]);
    return this.publish(userId);
  }

  /** アバターを外す */
  async removeAvatar(userId: string): Promise<Me> {
    const previous = await this.replaceAvatar(userId, null);
    if (previous) await this.storage.remove([previous]);
    return this.publish(userId);
  }

  /** アバター画像を開く。見てよい人かを確かめてから、保存場所を返す */
  async findAvatar(
    viewerId: string,
    userId: string,
  ): Promise<{ storageKey: string; mimeType: string; fileName: string }> {
    const { avatarKey } = await this.permissions.requireAvatarViewer(
      viewerId,
      userId,
    );
    return {
      storageKey: avatarKey,
      mimeType: typeOf(avatarKey),
      fileName: avatarKey.split("/").at(-1) ?? "avatar",
    };
  }

  /**
   * 表のアバターを替え、前のものを返す。同時に2回替えても、両方の古いファイルを確実に消せるよう、
   * 行をロックして読む
   */
  private replaceAvatar(
    userId: string,
    avatarKey: string | null,
  ): Promise<string | null> {
    return this.prisma.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<{ avatarKey: string | null }[]>`
        SELECT "avatarKey" FROM "User" WHERE id = ${userId}::uuid FOR UPDATE`;
      await tx.user.update({ where: { id: userId }, data: { avatarKey } });
      return row?.avatarKey ?? null;
    });
  }

  /**
   * 変更を全員に伝える。覚えていたログイン情報を消してから、
   * 本人と、所属する全ワークスペースへ配信する
   */
  private async publish(userId: string): Promise<Me> {
    const row = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        ...userColumns,
        workspaceMembers: { select: { workspaceId: true } },
      },
    });
    const { workspaceMembers, ...rest } = row;
    const user = toUserSummary(rest);
    await this.sessions.forgetUser(userId);
    this.realtime.toUserAndWorkspaces(
      userId,
      workspaceMembers.map(({ workspaceId }) => workspaceId),
      "user:updated",
      { user },
    );
    return user;
  }
}
