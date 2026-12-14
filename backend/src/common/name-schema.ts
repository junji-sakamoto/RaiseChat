import { z } from "zod";

// frontend/src/forms/name-schema.ts にも同じルールがある。変えたら両方を直す

/** ワークスペースとチャンネルの名前 */
export const nameSchema = z
  .string()
  .trim()
  .min(1, "名前を入力してください")
  .max(50, "50文字以内で入力してください")
  .regex(/^[^\p{Cc}\p{Zl}\p{Zp}]*$/u, "改行などの特殊な文字は使えません");
