import { z } from "zod";

// backend/src/messages/message-schema.ts にも同じルールがある。変えたら両方を直す

/** 本文の文字数と使えない文字。添付だけで送るときは、空でもよい */
export const messageTextSchema = z
  .string()
  .max(4000, "4,000文字以内で入力してください")
  // データベースに保存できない文字
  .refine((body) => !body.includes("\0"), "使えない文字が含まれています");

/** メッセージの本文(要件 M-1)。字下げにも意味があるため、前後の空白は削らない */
export const messageBodySchema = messageTextSchema.refine(
  (body) => body.trim() !== "",
  "メッセージを入力してください",
);

/** 検索の言葉(要件 M-9)。前後の空白は削る */
export const searchSchema = z.object({
  q: z
    .string()
    .trim()
    .min(1, "検索する言葉を入力してください")
    .max(100, "100文字以内で入力してください")
    .refine((q) => !q.includes("\0"), "使えない文字が含まれています"),
});
