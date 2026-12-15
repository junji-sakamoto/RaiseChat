import { Controller, Get, Param, Res } from "@nestjs/common";
import type { Response } from "express";
import { CurrentUser } from "../auth/session.guard.js";
import type { Me } from "../common/api-types.js";
import { idSchema } from "../common/id-schema.js";
import { ZodPipe } from "../common/zod.pipe.js";
import { StorageService } from "../storage/storage.service.js";
import { ProfileService } from "./profile.service.js";

@Controller("users")
export class UsersController {
  constructor(
    private readonly profile: ProfileService,
    private readonly storage: StorageService,
  ) {}

  /** アバター画像。本人と、同じワークスペースの人だけが見られる */
  @Get(":userId/avatar")
  async avatar(
    @CurrentUser() user: Me,
    @Param("userId", new ZodPipe(idSchema)) userId: string,
    @Res() response: Response,
  ): Promise<void> {
    const file = await this.profile.findAvatar(user.id, userId);
    await this.storage.serve(file.storageKey, response, file);
  }
}
