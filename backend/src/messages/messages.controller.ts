import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { CurrentUser } from "../auth/session.guard.js";
import type { Me, Message, MessagePage } from "../common/api-types.js";
import { idSchema } from "../common/id-schema.js";
import { ZodPipe } from "../common/zod.pipe.js";
import {
  type MessageInput,
  type MessagePageInput,
  messagePageSchema,
  messageSchema,
} from "./message-schema.js";
import { MessagesService } from "./messages.service.js";

@Controller()
export class MessagesController {
  constructor(private readonly messages: MessagesService) {}

  @Get("channels/:channelId/messages")
  list(
    @CurrentUser() user: Me,
    @Param("channelId", new ZodPipe(idSchema)) channelId: string,
    @Query(new ZodPipe(messagePageSchema)) { before }: MessagePageInput,
  ): Promise<MessagePage> {
    return this.messages.list(user.id, channelId, before);
  }

  @Post("channels/:channelId/messages")
  create(
    @CurrentUser() user: Me,
    @Param("channelId", new ZodPipe(idSchema)) channelId: string,
    @Body(new ZodPipe(messageSchema)) input: MessageInput,
  ): Promise<Message> {
    return this.messages.create(user.id, channelId, input);
  }

  @Patch("messages/:messageId")
  update(
    @CurrentUser() user: Me,
    @Param("messageId", new ZodPipe(idSchema)) messageId: string,
    @Body(new ZodPipe(messageSchema)) input: MessageInput,
  ): Promise<Message> {
    return this.messages.update(user.id, messageId, input);
  }

  /** 削除の印が付いたメッセージを返す */
  @Delete("messages/:messageId")
  delete(
    @CurrentUser() user: Me,
    @Param("messageId", new ZodPipe(idSchema)) messageId: string,
  ): Promise<Message> {
    return this.messages.delete(user.id, messageId);
  }
}
