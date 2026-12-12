import { Module } from "@nestjs/common";
import { RealtimeModule } from "../realtime/realtime.module.js";
import { AuthController } from "./auth.controller.js";
import { AuthService } from "./auth.service.js";
import { SessionModule } from "./session.module.js";

@Module({
  imports: [SessionModule, RealtimeModule],
  controllers: [AuthController],
  providers: [AuthService],
})
export class AuthModule {}
