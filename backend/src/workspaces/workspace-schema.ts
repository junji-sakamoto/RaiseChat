import { z } from "zod";
import { nameSchema } from "../common/name-schema.js";

// frontend/src/workspaces/workspace-schema.ts にも同じルールがある。変えたら両方を直す

/** ワークスペースの作成(要件 W-1) */
export const createWorkspaceSchema = z.object({
  name: nameSchema,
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
