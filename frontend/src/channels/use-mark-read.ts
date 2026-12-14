import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { channelsApi, channelsQuery } from "../api/channels";
import { ApiError } from "../api/client";
import { usePageVisible } from "./use-page-visible";

/**
 * 開いている会話を既読にする。parentId を渡すと、そのスレッドのメンションを既読にする。
 * latestId は、画面に出ている最も新しいもの。取得が終わるまでは渡さない。
 */
export function useMarkRead(
  workspaceId: string,
  channelId: string,
  latestId: string | undefined,
  parentId?: string,
): void {
  const visible = usePageVisible();
  const { data } = useQuery(channelsQuery(workspaceId));
  const channel = data?.find(({ id }) => id === channelId);
  const hasUnread =
    channel !== undefined &&
    (parentId
      ? channel.threadMentions.some((thread) => thread.parentId === parentId)
      : channel.unreadCount > 0 || channel.mentionCount > 0);
  // 件数は、サーバーからの unread:changed を受けて取り直す。失敗しても未読が残るだけなので、知らせない
  const { mutate } = useMutation({
    mutationFn: (messageId: string) => channelsApi.read(channelId, messageId),
    retry: (count, error) => !(error instanceof ApiError) && count < 2,
  });

  useEffect(() => {
    if (visible && hasUnread && latestId) mutate(latestId);
  }, [visible, hasUnread, latestId, mutate]);
}
