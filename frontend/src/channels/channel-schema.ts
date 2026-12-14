import { z } from "zod";
import { nameSchema } from "../forms/name-schema";

// backend/src/channels/channel-schema.ts にも同じルールがある。変えたら両方を直す

/** チャンネルの作成(要件 O-3) */
export const createChannelSchema = z.object({
  name: nameSchema,
  type: z.enum(["PUBLIC", "PRIVATE"], "種類を選んでください"),
});

export type CreateChannelInput = z.infer<typeof createChannelSchema>;
