import {
  type InfiniteData,
  infiniteQueryOptions,
  type QueryClient,
} from "@tanstack/react-query";
import { request } from "./client";
import type { Message, MessagePage } from "./types";
import { workspaceKey } from "./workspaces";

type Pages = InfiniteData<MessagePage, unknown>;

/** 会話。1ページ目が最新で、次のページほど古い */
export const messagesQuery = (workspaceId: string, channelId: string) =>
  infiniteQueryOptions({
    queryKey: [...workspaceKey(workspaceId), "messages", channelId],
    queryFn: ({ pageParam }) =>
      request<MessagePage>(
        `/api/channels/${channelId}/messages${pageParam ? `?before=${pageParam}` : ""}`,
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: ({ messages, hasMore }) =>
      hasMore ? messages.at(-1)?.id : undefined,
    // 変更は配信で1件ずつ反映する。取り直すのは、つなぎ直したときだけ(RealtimeProvider)
    staleTime: Infinity,
  });

export const messagesApi = {
  create: (channelId: string, body: string) =>
    request<Message>(`/api/channels/${channelId}/messages`, {
      method: "POST",
      body: { body },
    }),
  update: (messageId: string, body: string) =>
    request<Message>(`/api/messages/${messageId}`, {
      method: "PATCH",
      body: { body },
    }),
  delete: (messageId: string) =>
    request<Message>(`/api/messages/${messageId}`, { method: "DELETE" }),
};

/** 新しい順。同じ時刻ならIDで比べる(バックエンドの並び順と同じ) */
function newestFirst(a: Message, b: Message): number {
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
  return a.id < b.id ? 1 : -1;
}

/** 返事と配信は順番が前後することがある。古い内容で上書きしない */
function newer(current: Message, next: Message): Message {
  if (current.isDeleted) return current;
  if (next.isDeleted) return next;
  return (next.editedAt ?? "") >= (current.editedAt ?? "") ? next : current;
}

function put(data: Pages, message: Message, isNew: boolean): Pages {
  let found = false;
  const pages = data.pages.map((page) => {
    if (!page.messages.some(({ id }) => id === message.id)) return page;
    found = true;
    return {
      ...page,
      messages: page.messages.map((current) =>
        current.id === message.id ? newer(current, message) : current,
      ),
    };
  });
  // まだ読み込んでいない古いメッセージの編集や削除は、読み込むときに反映される
  if (found || !isNew) return { ...data, pages };
  const [latest, ...older] = pages;
  return {
    ...data,
    pages: [
      { ...latest, messages: [...latest.messages, message].sort(newestFirst) },
      ...older,
    ],
  };
}

/**
 * 送信の返事や配信で受け取った1件を、会話に反映する。
 * 同じものを2回受け取っても、二重にはならない。isNew は、新しい投稿のときだけ true。
 */
export function applyMessage(
  queryClient: QueryClient,
  workspaceId: string,
  message: Message,
  isNew: boolean,
): void {
  const { queryKey } = messagesQuery(workspaceId, message.channelId);
  queryClient.setQueryData(queryKey, (data) =>
    data ? put(data, message, isNew) : data,
  );
  // 取得の途中だと、その結果で上書きされて消える。終わってから、もう一度反映する
  const isFetching = () =>
    queryClient.getQueryState(queryKey)?.fetchStatus === "fetching";
  if (!isFetching()) return;
  const stop = queryClient.getQueryCache().subscribe(() => {
    if (isFetching()) return;
    stop();
    applyMessage(queryClient, workspaceId, message, isNew);
  });
}
