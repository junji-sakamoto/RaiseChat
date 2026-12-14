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
  ChannelSummary,
  Me,
  WorkspaceMember,
  WorkspaceSummary,
} from "../common/api-types.js";
import { idSchema } from "../common/id-schema.js";
import { ZodPipe } from "../common/zod.pipe.js";
import {
  type CreateWorkspaceInput,
  createWorkspaceSchema,
  type InviteMemberInput,
  inviteMemberSchema,
} from "./workspace-schema.js";
import { WorkspacesService } from "./workspaces.service.js";

@Controller("workspaces")
export class WorkspacesController {
  constructor(private readonly workspaces: WorkspacesService) {}

  @Get()
  list(@CurrentUser() user: Me): Promise<WorkspaceSummary[]> {
    return this.workspaces.list(user.id);
  }

  @Post()
  create(
    @CurrentUser() user: Me,
    @Body(new ZodPipe(createWorkspaceSchema)) input: CreateWorkspaceInput,
  ): Promise<WorkspaceSummary> {
    return this.workspaces.create(user.id, input);
  }

  @Get(":workspaceId/members")
  members(
    @CurrentUser() user: Me,
    @Param("workspaceId", new ZodPipe(idSchema)) workspaceId: string,
  ): Promise<WorkspaceMember[]> {
    return this.workspaces.members(user.id, workspaceId);
  }

  @Post(":workspaceId/members")
  invite(
    @CurrentUser() user: Me,
    @Param("workspaceId", new ZodPipe(idSchema)) workspaceId: string,
    @Body(new ZodPipe(inviteMemberSchema)) input: InviteMemberInput,
  ): Promise<{ id: string }> {
    return this.workspaces.invite(user.id, workspaceId, input);
  }

  @Delete(":workspaceId/members/:userId")
  @HttpCode(204)
  kick(
    @CurrentUser() user: Me,
    @Param("workspaceId", new ZodPipe(idSchema)) workspaceId: string,
    @Param("userId", new ZodPipe(idSchema)) userId: string,
  ): Promise<void> {
    return this.workspaces.kick(user.id, workspaceId, userId);
  }

  @Get(":workspaceId/channels")
  channels(
    @CurrentUser() user: Me,
    @Param("workspaceId", new ZodPipe(idSchema)) workspaceId: string,
  ): Promise<ChannelSummary[]> {
    return this.workspaces.channels(user.id, workspaceId);
  }
}
