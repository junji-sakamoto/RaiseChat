import { z } from "zod";
import { idSchema } from "../common/id-schema.js";
import { nameSchema } from "../common/name-schema.js";

// frontend/src/channels/channel-schema.ts にも同じルールがある。変えたら両方を直す

/** チャンネルの作成(要件 O-3) */
export const createChannelSchema = z.object({
  name: nameSchema,
  type: z.enum(["PUBLIC", "PRIVATE"], "種類を選んでください"),
});

/** プライベートチャンネルへの招待(要件 W-3) */
export const inviteToChannelSchema = z.object({ userId: idSchema });

/** DMを開く(要件 M-2)。userId は相手 */
export const openDmSchema = z.object({ userId: idSchema });

/** 既読にする(要件 N-1、N-2)。messageId は、読んだ中で最も新しいもの */
export const markReadSchema = z.object({ messageId: idSchema });

export type MarkReadInput = z.infer<typeof markReadSchema>;
export type OpenDmInput = z.infer<typeof openDmSchema>;
export type CreateChannelInput= z.infer<typeof createChannelSchema>;
export type InviteToChannelInput = z.infer<typeof inviteToChannelSchema>;
