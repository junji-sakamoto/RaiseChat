import { randomUUID } from "node:crypto";
import { basename } from "node:path";
import { Injectable } from "@nestjs/common";
import { ApiError } from "../common/api-error.js";
import type { Attachment } from "../common/api-types.js";
import { isForeignKeyViolation } from "../common/prisma-errors.js";
import {
  channelNotFound,
  PermissionsService,
} from "../permissions/permissions.service.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { StorageService } from "../storage/storage.service.js";
import { detectFileType, FILE_LIMITS } from "./file-type.js";

/** 受け取ったファイル。multerが作る形のうち、使うところだけ */
export type UploadedFileData = { buffer: Buffer; originalname: string };

// 送信されないまま、この時間が過ぎたファイルは消す
const PENDING_MS = 24 * 60 * 60 * 1000;

export const attachmentColumns = {
  id: true,
  fileName: true,
  mimeType: true,
  size: true,
} as const;

/** 表示用の名前。フォルダの部分や制御文字を除き、長すぎるものは切る */
function displayName(original: string): string {
  // oxlint-disable-next-line no-control-regex -- 制御文字を取り除くため
  const name = basename(original.replaceAll("\\", "/")).replace(/[\0-\x1f\x7f]/g, "");
  // 絵文字などを途中で切らないよう、見た目の1文字ずつで数える
  const characters = Array.from(
    new Intl.Segmenter().segment(name),
    ({ segment }) => segment,
  );
  return characters.slice(0, 200).join("") || "file";
}

@Injectable()
export class AttachmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionsService,
    private readonly storage: StorageService,
  ) {}

  /** アップロード。送信前の状態で保存し、送信のときにメッセージと結び付ける */
  async upload(
    userId: string,
    channelId: string,
    file: UploadedFileData | undefined,
  ): Promise<Attachment> {
    if (!file) {
      throw new ApiError(400, "INVALID_INPUT", "ファイルを選んでください");
    }
    const mimeType = detectFileType(file.buffer);
    if (!mimeType) {
      throw new ApiError(
        400,
        "UNSUPPORTED_FILE",
        "画像(JPEG、PNG、GIF、WebP)か動画(MP4、WebM)を選んでください",
      );
    }
    if (file.buffer.length > FILE_LIMITS[mimeType]) {
      const limit = FILE_LIMITS[mimeType] / 1024 / 1024;
      throw new ApiError(
        413,
        "FILE_TOO_LARGE",
        `${mimeType.startsWith("image/") ? "画像" : "動画"}は${limit}MBまでです`,
      );
    }
    await this.permissions.requireSender(userId, channelId);
    await this.removeStale(userId);

    const storageKey = `attachments/${channelId}/${randomUUID()}`;
    await this.storage.save(storageKey, file.buffer, mimeType);
    try {
      return await this.prisma.attachment.create({
        data: {
          channelId,
          uploaderId: userId,
          storageKey,
          fileName: displayName(file.originalname),
          mimeType,
          size: file.buffer.length,
        },
        select: attachmentColumns,
      });
    } catch (error) {
      await this.storage.remove([storageKey]);
      // 確認した直後に、チャンネルが削除された
      if (isForeignKeyViolation(error)) throw channelNotFound();
      throw error;
    }
  }

  /** 開いてよいファイルの、保存場所と表示に使う情報 */
  find(userId: string, attachmentId: string) {
    return this.permissions.requireAttachmentReader(userId, attachmentId);
  }

  /** 送られないまま時間が過ぎた、自分のファイルを消す */
  private async removeStale(userId: string): Promise<void> {
    const before = new Date(Date.now() - PENDING_MS);
    // 探してから消すと、その間に送信されたファイルまで消してしまうため、
    // 消した行の保存場所を、消すのと同時に受け取る
    const removed = await this.prisma.$queryRaw<{ storageKey: string }[]>`
      DELETE FROM "Attachment"
      WHERE "uploaderId" = ${userId}::uuid
        AND "messageId" IS NULL
        AND "createdAt" < ${before}
      RETURNING "storageKey"`;
    await this.storage.remove(removed.map(({ storageKey }) => storageKey));
  }
}
