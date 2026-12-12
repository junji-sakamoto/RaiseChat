export type UnreadTarget = {
  authorId: string;
  parentId: string | null;
  createdAt: Date;
};

/** チャンネルの未読件数を数える。決まりは docs/04-database.md の「未読は計算で求める」を参照 */
export function countUnread(
  messages: UnreadTarget[],
  userId: string,
  lastReadAt: Date,
): number {
  return messages.filter(
    (message) =>
      message.createdAt > lastReadAt &&
      message.authorId !== userId &&
      message.parentId === null,
  ).length;
}
