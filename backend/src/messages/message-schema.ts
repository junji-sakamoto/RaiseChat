import { z } from "zod";
import { idSchema } from "../common/id-schema.js";

// frontend/src/messages/message-schema.ts にも同じルールがある。変えたら両方を直す

/** メッセージの本文(要件 M-1)。字下げにも意味があるため、前後の空白は削らない */
export const messageBodySchema = z
  .string()
  .max(4000, "4,000文字以内で入力してください")
  .refine((body) => body.trim() !== "", "メッセージを入力してください")
  // データベースに保存できない文字
  .refine((body) => !body.includes("\0"), "使えない文字が含まれています");

/** 送信。parentId を付けると、そのメッセージへの返信になる */
export const createMessageSchema = z.object({
  body: messageBodySchema,
  parentId: idSchema.optional(),
});

/** 編集 */
export const updateMessageSchema = z.object({ body: messageBodySchema });

// 絵文字1つ。肌の色や、つないで1つに見えるものも含む。
// v フラグは今の TypeScript の target では直接書けないため、RegExp で作る
const singleEmoji = new RegExp("^\\p{RGI_Emoji}$", "v");

/** リアクションの絵文字(要件 M-7) */
export const emojiSchema = z
  .string()
  .regex(singleEmoji, "絵文字を1つだけ指定してください");

/** 会話の取得。before のメッセージより古いものを返す */
export const messagePageSchema = z.object({ before: idSchema.optional() });

export type CreateMessageInput = z.infer<typeof createMessageSchema>;
export type UpdateMessageInput = z.infer<typeof updateMessageSchema>;
export type MessagePageInput = z.infer<typeof messagePageSchema>;
