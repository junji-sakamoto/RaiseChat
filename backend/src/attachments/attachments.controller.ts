import {
  Controller,
  Get,
  Param,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Response } from "express";
import { CurrentUser } from "../auth/session.guard.js";
import type { Attachment, Me } from "../common/api-types.js";
import { idSchema } from "../common/id-schema.js";
import { ZodPipe } from "../common/zod.pipe.js";
import { StorageService } from "../storage/storage.service.js";
import {
  AttachmentsService,
  type UploadedFileData,
} from "./attachments.service.js";
import { MAX_FILE_SIZE } from "./file-type.js";

// 表示のときに付ける見出し。エラーを返すときは外す
const FILE_HEADERS = [
  "Content-Type",
  "Content-Disposition",
  "Content-Security-Policy",
  "Cache-Control",
];

@Controller()
export class AttachmentsController {
  constructor(
    private readonly attachments: AttachmentsService,
    private readonly storage: StorageService,
  ) {}

  /**
   * アップロード。1回に1ファイルを、file という名前で送る。
   * 上限を超えた分は読まずに413を返す。種類ごとの上限は、中身を見てから確かめる
   */
  @Post("channels/:channelId/attachments")
  @UseInterceptors(
    FileInterceptor("file", {
      limits: { fileSize: MAX_FILE_SIZE, files: 1, fields: 0 },
      // 日本語のファイル名を、文字化けさせずに受け取る
      defParamCharset: "utf8",
    }),
  )
  upload(
    @CurrentUser() user: Me,
    @Param("channelId", new ZodPipe(idSchema)) channelId: string,
    @UploadedFile() file: UploadedFileData | undefined,
  ): Promise<Attachment> {
    return this.attachments.upload(user.id, channelId, file);
  }

  /** 表示。権限を確かめてから、本体を返す(公開先では、期限つきURLへ移動させる) */
  @Get("attachments/:attachmentId")
  async show(
    @CurrentUser() user: Me,
    @Param("attachmentId", new ZodPipe(idSchema)) attachmentId: string,
    @Res() response: Response,
  ): Promise<void> {
    const file = await this.attachments.find(user.id, attachmentId);
    response.set({
      "Content-Type": file.mimeType,
      // ダウンロードさせずにその場で表示する。保存するときは元の名前を使う
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      // 万一中身がページとして開かれても、スクリプトを動かさない
      "Content-Security-Policy": "sandbox",
      // 本人のブラウザにだけ、短い間覚えさせる。キックの後も長く見え続けないようにする
      "Cache-Control": "private, max-age=60",
    });
    try {
      await this.storage.send(file.storageKey, response);
    } catch (error) {
      if (!response.headersSent) {
        for (const name of FILE_HEADERS) response.removeHeader(name);
      }
      throw error;
    }
  }
}
