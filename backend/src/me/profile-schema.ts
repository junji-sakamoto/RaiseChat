import { z } from "zod";
import { emojiSchema } from "../messages/message-schema.js";

// frontend/src/profile/profile-schema.ts にも同じルールがある。変えたら両方を直す

// 改行などの特殊な文字は使えない
const plainText = /^[^\p{Cc}\p{Zl}\p{Zp}]*$/u;
const SPECIAL = "改行などの特殊な文字は使えません";

/** 絵文字などを1文字と数える。見た目の1文字ずつ */
const length = (value: string) =>
  [...new Intl.Segmenter().segment(value)].length;

/** プロフィールの変更(要件 A-4)。ステータスは空にすると消える */
export const updateProfileSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, "表示名を入力してください")
    .refine((value) => length(value) <= 30, "30文字以内で入力してください")
    .regex(plainText, SPECIAL),
  statusEmoji: z
    .string()
    .trim()
    .transform((value) => value || null)
    .pipe(emojiSchema.nullable()),
  statusText: z
    .string()
    .trim()
    .refine((value) => length(value) <= 100, "100文字以内で入力してください")
    .regex(plainText, SPECIAL)
    .transform((value) => value || null),
});

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
