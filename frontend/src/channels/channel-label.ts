import type { ChannelSummary } from "../api/types";

/** 画面に出す名前。DMは相手の表示名、チャンネルは種類の印を付ける */
export function channelLabel({ type, name, partner }: ChannelSummary): string {
  if (type === "DM") return partner?.displayName ?? "DM";
  return `${type === "PRIVATE" ? "🔒" : "#"} ${name}`;
}
