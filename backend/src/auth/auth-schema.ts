import { z } from "zod";

/** 新規登録の入力ルール(要件 A-1)。frontend/src/auth/auth-schema.ts にも同じルールがある */
export const registerSchema = z.object({
  loginId: z
    .string()
    .regex(
      /^[a-z0-9_]{3,20}$/,
      "半角の英小文字、数字、_ を使って3〜20文字で入力してください",
    ),
  // bcryptは72バイトまでしか使わないため、半角に限って72文字を上限にする
  password: z
    .string()
    .regex(
      /^[\x21-\x7e]{8,72}$/,
      "半角の英数字と記号を使って8〜72文字で入力してください",
    ),
});

/** ログインでは細かいルールを見せず、入力の有無と長さだけを確かめる */
export const loginSchema = z.object({
  loginId: z
    .string()
    .min(1, "ユーザーIDを入力してください")
    .max(100, "ユーザーIDが長すぎます")
    .regex(/^[\x21-\x7e]*$/, "半角で入力してください"),
  password: z
    .string()
    .min(1, "パスワードを入力してください")
    .max(200, "パスワードが長すぎます"),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
