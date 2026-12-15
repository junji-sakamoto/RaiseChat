import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import { CurrentUser } from "../auth/session.guard.js";
import type {
  Me,
  Message,
  MessagePage,
  ThreadPage,
} from "../common/api-types.js";
import { idSchema } from "../common/id-schema.js";
import { ZodPipe } from "../common/zod.pipe.js";
import {
  type CreateMessageInput,
  createMessageSchema,
  emojiSchema,
  type MessagePageInput,
  messagePageSchema,
  type SearchInput,
  searchSchema,
  type UpdateMessageInput,
  updateMessageSchema,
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
    @Body(new ZodPipe(createMessageSchema)) input: CreateMessageInput,
  ): Promise<Message> {
    return this.messages.create(user.id, channelId, input);
  }

  /** スレッドの取得 */
  @Get("messages/:messageId/replies")
  replies(
    @CurrentUser() user: Me,
    @Param("messageId", new ZodPipe(idSchema)) messageId: string,
    @Query(new ZodPipe(messagePageSchema)) { before }: MessagePageInput,
  ): Promise<ThreadPage> {
    return this.messages.replies(user.id, messageId, before);
  }

  /** 検索。自分が参加しているチャンネルとDMのメッセージだけ */
  @Get("workspaces/:workspaceId/search")
  search(
    @CurrentUser() user: Me,
    @Param("workspaceId", new ZodPipe(idSchema)) workspaceId: string,
    @Query(new ZodPipe(searchSchema)) { q }: SearchInput,
  ): Promise<MessagePage> {
    return this.messages.search(user.id, workspaceId, q);
  }

  @Patch("messages/:messageId")
  update(
    @CurrentUser() user: Me,
    @Param("messageId", new ZodPipe(idSchema)) messageId: string,
    @Body(new ZodPipe(updateMessageSchema)) input: UpdateMessageInput,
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

  /** リアクションを付ける。付いた後のメッセージを返す */
  @Put("messages/:messageId/reactions/:emoji")
  react(
    @CurrentUser() user: Me,
    @Param("messageId", new ZodPipe(idSchema)) messageId: string,
    @Param("emoji", new ZodPipe(emojiSchema)) emoji: string,
  ): Promise<Message> {
    return this.messages.react(user.id, messageId, emoji);
  }

  @Delete("messages/:messageId/reactions/:emoji")
  unreact(
    @CurrentUser() user: Me,
    @Param("messageId", new ZodPipe(idSchema)) messageId: string,
    @Param("emoji", new ZodPipe(emojiSchema)) emoji: string,
  ): Promise<Message> {
    return this.messages.unreact(user.id, messageId, emoji);
  }
}
