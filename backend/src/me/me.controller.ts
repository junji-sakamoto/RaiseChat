import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Patch,
  Put,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { CurrentUser } from "../auth/session.guard.js";
import type { Me } from "../common/api-types.js";
import { ZodPipe } from "../common/zod.pipe.js";
import {
  type UpdateProfileInput,
  updateProfileSchema,
} from "./profile-schema.js";
import {
  AVATAR_MAX_SIZE,
  type AvatarFile,
  ProfileService,
} from "./profile.service.js";

@Controller("me")
export class MeController {
  constructor(private readonly profile: ProfileService) {}

  /** ログイン中の本人の情報 */
  @Get()
  @Header("Cache-Control", "no-store")
  get(@CurrentUser() user: Me): Me {
    return user;
  }

  /** 表示名とステータスの変更 */
  @Patch()
  update(
    @CurrentUser() user: Me,
    @Body(new ZodPipe(updateProfileSchema)) input: UpdateProfileInput,
  ): Promise<Me> {
    return this.profile.update(user.id, input);
  }

  /**
   * アバターを置く。file という名前で1つ送る。
   * 上限より1バイトだけ多く受け取り、超えたときは「5MBまで」と知らせる
   */
  @Put("avatar")
  @UseInterceptors(
    FileInterceptor("file", {
      limits: { fileSize: AVATAR_MAX_SIZE + 1, files: 1, fields: 0 },
    }),
  )
  setAvatar(
    @CurrentUser() user: Me,
    @UploadedFile() file: AvatarFile | undefined,
  ): Promise<Me> {
    return this.profile.setAvatar(user.id, file);
  }

  /** アバターを外す */
  @Delete("avatar")
  removeAvatar(@CurrentUser() user: Me): Promise<Me> {
    return this.profile.removeAvatar(user.id);
  }
}
