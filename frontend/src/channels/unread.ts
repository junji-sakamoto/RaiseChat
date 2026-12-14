import type { ChannelSummary } from "../api/types";

/**
 * 左の一覧とブラウザのタブに出す、未読の知らせ(要件 N-1、N-2)。
 * count は、DMでは未読の投稿、チャンネルでは自分へのメンション。どちらもスレッド内のメンションを足す。
 * 今見ている会話(viewing)の分は、すぐ既読になるため数えない。新着のたびに一瞬太字になるのを防ぐ。
 */
export function notify(
  { type, unreadCount, mentionCount, threadMentions }: ChannelSummary,
  viewing: boolean,
): { hasUnread: boolean; count: number } {
  const unread = viewing ? 0 : unreadCount;
  const mentions = viewing ? 0 : mentionCount;
  const inThreads = threadMentions.reduce((sum, { count }) => sum + count, 0);
  // DMのメンションは未読の投稿と重なる。既読の投稿を編集して呼ばれたときは、メンションだけが残る
  const main = type === "DM" ? Math.max(unread, mentions) : mentions;
  const count = main + inThreads;
  return { hasUnread: unread > 0 || count > 0, count };
}
