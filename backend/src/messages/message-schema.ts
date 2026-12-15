import { z } from "zod";
import { MAX_ATTACHMENTS } from "../attachments/file-type.js";
import { idSchema } from "../common/id-schema.js";

// frontend/src/messages/message-schema.ts にも同じルールがある。変えたら両方を直す

const isBlank = (body: string) => body.trim() === "";
const BLANK_MESSAGE = "メッセージを入力してください";

/** 本文の文字数と使えない文字。空かどうかは、使う場面ごとに確かめる */
const bodyTextSchema = z
  .string()
  .max(4000, "4,000文字以内で入力してください")
  // データベースに保存できない文字
  .refine((body) => !body.includes("\0"), "使えない文字が含まれています");

/** メッセージの本文(要件 M-1)。字下げにも意味があるため、前後の空白は削らない */
export const messageBodySchema = bodyTextSchema.refine(
  (body) => !isBlank(body),
  BLANK_MESSAGE,
);

/**
 * 送信。parentId を付けると、そのメッセージへの返信になる。
 * attachmentIds は、先にアップロードしたファイル(要件 M-6)。添付があれば、本文は空でもよい
 */
export const createMessageSchema = z
  .object({
    body: bodyTextSchema,
    parentId: idSchema.optional(),
    attachmentIds: z
      .array(idSchema)
      .max(MAX_ATTACHMENTS, `添付は${MAX_ATTACHMENTS}件までです`)
      .refine(
        (ids) => new Set(ids).size === ids.length,
        "同じファイルが2回指定されています",
      )
      .default([]),
  })
  .refine(
    ({ body, attachmentIds }) => !isBlank(body) || attachmentIds.length > 0,
    { message: BLANK_MESSAGE, path: ["body"] },
  );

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

/** 検索の言葉(要件 M-9)。前後の空白は削る */
export const searchSchema = z.object({
  q: z
    .string()
    .trim()
    .min(1, "検索する言葉を入力してください")
    .max(100, "100文字以内で入力してください")
    .refine((q) => !q.includes("\0"), "使えない文字が含まれています"),
});

export type SearchInput = z.infer<typeof searchSchema>;
