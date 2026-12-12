import { Module } from "@nestjs/common";
import { SessionModule } from "../auth/session.module.js";
import { RealtimeGateway } from "./realtime.gateway.js";

@Module({
  imports: [SessionModule],
  providers: [RealtimeGateway],
  exports: [RealtimeGateway],
})
export class RealtimeModule {}
