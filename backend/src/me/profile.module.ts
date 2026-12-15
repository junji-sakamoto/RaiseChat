import { Module } from "@nestjs/common";
import { SessionModule } from "../auth/session.module.js";
import { RealtimeModule } from "../realtime/realtime.module.js";
import { MeController } from "./me.controller.js";
import { ProfileService } from "./profile.service.js";
import { UsersController } from "./users.controller.js";

/** 本人の情報と、プロフィール(要件 A-4) */
@Module({
  imports: [SessionModule, RealtimeModule],
  controllers: [MeController, UsersController],
  providers: [ProfileService],
})
export class ProfileModule {}
