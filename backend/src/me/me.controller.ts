import { Controller, Get, Header } from "@nestjs/common";
import { CurrentUser } from "../auth/session.guard.js";
import type { Me } from "../common/api-types.js";

@Controller("me")
export class MeController {
  /** ログイン中の本人の情報 */
  @Get()
  @Header("Cache-Control", "no-store")
  get(@CurrentUser() user: Me): Me {
    return user;
  }
}
