import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
} from "@nestjs/common";
import { CurrentUser } from "../auth/session.guard.js";
import type {
  BrowseChannel,
  ChannelMember,
  ChannelSummary,
  Me,
} from "../common/api-types.js";
import { idSchema } from "../common/id-schema.js";
import { ZodPipe } from "../common/zod.pipe.js";
import {
  type CreateChannelInput,
  createChannelSchema,
  type InviteToChannelInput,
  inviteToChannelSchema,
  type MarkReadInput,
  markReadSchema,
  type OpenDmInput,
  openDmSchema,
} from "./channel-schema.js";
import { ChannelsService } from "./channels.service.js";
import { DmsService } from "./dms.service.js";
import { UnreadService } from "./unread.service.js";

@Controller()
export class ChannelsController {
  constructor(
    private readonly channels: ChannelsService,
    private readonly dms: DmsService,
    private readonly unread: UnreadService,
  ) {}

  /** DMを開く。なければ作る */
  @Post("workspaces/:workspaceId/dms")
  @HttpCode(200)
  openDm(
    @CurrentUser() user: Me,
    @Param("workspaceId", new ZodPipe(idSchema)) workspaceId: string,
    @Body(new ZodPipe(openDmSchema)) input: OpenDmInput,
  ): Promise<ChannelSummary> {
    return this.dms.open(user.id, workspaceId, input);
  }

  @Get("workspaces/:workspaceId/channels")
  list(
    @CurrentUser() user: Me,
    @Param("workspaceId", new ZodPipe(idSchema)) workspaceId: string,
  ): Promise<ChannelSummary[]> {
    return this.channels.list(user.id, workspaceId);
  }

  @Get("workspaces/:workspaceId/channels/browse")
  browse(
    @CurrentUser() user: Me,
    @Param("workspaceId", new ZodPipe(idSchema)) workspaceId: string,
  ): Promise<BrowseChannel[]> {
    return this.channels.browse(user.id, workspaceId);
  }

  @Post("workspaces/:workspaceId/channels")
  create(
    @CurrentUser() user: Me,
    @Param("workspaceId", new ZodPipe(idSchema)) workspaceId: string,
    @Body(new ZodPipe(createChannelSchema)) input: CreateChannelInput,
  ): Promise<ChannelSummary> {
    return this.channels.create(user.id, workspaceId, input);
  }

  @Delete("channels/:channelId")
  @HttpCode(204)
  delete(
    @CurrentUser() user: Me,
    @Param("channelId", new ZodPipe(idSchema)) channelId: string,
  ): Promise<void> {
    return this.channels.delete(user.id, channelId);
  }

  @Post("channels/:channelId/join")
  @HttpCode(200)
  join(
    @CurrentUser() user: Me,
    @Param("channelId", new ZodPipe(idSchema)) channelId: string,
  ): Promise<ChannelSummary> {
    return this.channels.join(user.id, channelId);
  }

  /** 既読にする */
  @Post("channels/:channelId/read")
  @HttpCode(204)
  read(
    @CurrentUser() user: Me,
    @Param("channelId", new ZodPipe(idSchema)) channelId: string,
    @Body(new ZodPipe(markReadSchema)) input: MarkReadInput,
  ): Promise<void> {
    return this.unread.read(user.id, channelId, input);
  }

  @Get("channels/:channelId/members")
  members(
    @CurrentUser() user: Me,
    @Param("channelId", new ZodPipe(idSchema)) channelId: string,
  ): Promise<ChannelMember[]> {
    return this.channels.members(user.id, channelId);
  }

  @Post("channels/:channelId/members")
  @HttpCode(204)
  invite(
    @CurrentUser() user: Me,
    @Param("channelId", new ZodPipe(idSchema)) channelId: string,
    @Body(new ZodPipe(inviteToChannelSchema)) input: InviteToChannelInput,
  ): Promise<void> {
    return this.channels.invite(user.id, channelId, input);
  }
}
