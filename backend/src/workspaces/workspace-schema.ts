import { z } from "zod";

// frontend/src/workspaces/workspace-schema.ts にも同じルールがある。変えたら両方を直す

/** ワークスペースの作成(要件 W-1) */
export const createWorkspaceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "名前を入力してください")
    .max(50, "50文字以内で入力してください")
    .regex(/^[^\p{Cc}\p{Zl}\p{Zp}]*$/u, "改行などの特殊な文字は使えません"),
});

/** 招待(要件 O-1) */
export const inviteMemberSchema = z.object({
  loginId: z
    .string()
    .trim()
    .regex(
      /^[a-z0-9_]{3,20}$/,
      "ユーザーIDは、半角の英小文字、数字、_ の3〜20文字です",
    ),
});

export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;
export type InviteMemberInput = z.infer<typeof inviteMemberSchema>;
