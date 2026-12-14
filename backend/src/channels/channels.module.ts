import { Module } from "@nestjs/common";
import { RealtimeModule } from "../realtime/realtime.module.js";
import { ChannelsController } from "./channels.controller.js";
import { ChannelsService } from "./channels.service.js";
import { DmsService } from "./dms.service.js";
import { UnreadService } from "./unread.service.js";

@Module({
  imports: [RealtimeModule],
  controllers: [ChannelsController],
  providers: [ChannelsService, DmsService, UnreadService],
})
export class ChannelsModule {}
