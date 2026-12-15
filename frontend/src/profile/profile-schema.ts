import { z } from "zod";

// backend/src/me/profile-schema.ts と backend/src/me/profile.service.ts にも
// 同じルールがある。変えたら両方を直す

const MB = 1024 * 1024;

/** アバターの大きさの上限(要件 A-4) */
export const AVATAR_MAX_SIZE = 5 * MB;

/** アバターにできる種類。ファイルを選ぶ画面でも、これだけを表示する */
export const AVATAR_ACCEPT = "image/jpeg,image/png,image/gif,image/webp";

// 改行などの特殊な文字は使えない
const plainText = /^[^\p{Cc}\p{Zl}\p{Zp}]*$/u;
const SPECIAL = "改行などの特殊な文字は使えません";

// 絵文字1つ。v フラグは今の TypeScript の target では直接書けないため、RegExp で作る
const singleEmoji = new RegExp("^\\p{RGI_Emoji}$", "v");

/** 絵文字などを1文字と数える。見た目の1文字ずつ */
const length = (value: string) =>
  [...new Intl.Segmenter().segment(value)].length;

/** プロフィールの変更(要件 A-4)。ステータスは空にすると消える */
export const profileSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, "表示名を入力してください")
    .refine((value) => length(value) <= 30, "30文字以内で入力してください")
    .regex(plainText, SPECIAL),
  statusEmoji: z
    .string()
    .trim()
    .refine(
      (value) => value === "" || singleEmoji.test(value),
      "絵文字を1つだけ入力してください",
    ),
  statusText: z
    .string()
    .trim()
    .refine((value) => length(value) <= 100, "100文字以内で入力してください")
    .regex(plainText, SPECIAL),
});

export type ProfileInput = z.infer<typeof profileSchema>;

/** 選んだアバターの問題。なければ undefined。本当の判定は、サーバーが中身を見て行う */
export function avatarProblem(file: File): string | undefined {
  if (!AVATAR_ACCEPT.split(",").includes(file.type)) {
    return "画像(JPEG、PNG、GIF、WebP)を選んでください";
  }
  if (file.size > AVATAR_MAX_SIZE) return "アバターは5MBまでです";
  return undefined;
}
