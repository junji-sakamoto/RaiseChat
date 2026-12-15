import {
  type InfiniteData,
  infiniteQueryOptions,
  type QueryClient,
  queryOptions,
  type QueryKey,
} from "@tanstack/react-query";
import { request } from "./client";
import type {
  Attachment,
  Message,
  MessagePage,
  ThreadPage,
  UserSummary,
} from "./types";
import { workspaceKey } from "./workspaces";

type Pages<Page extends MessagePage> = InfiniteData<Page, unknown>;

const beforeParam = (id: string | undefined) => (id ? `?before=${id}` : "");

/** 50件ずつ、新しいほうから取るための共通の設定 */
const paging = {
  initialPageParam: undefined as string | undefined,
  getNextPageParam: ({ messages, hasMore }: MessagePage) =>
    hasMore ? messages.at(-1)?.id : undefined,
  // 変更は配信で1件ずつ反映する。取り直すのは、つなぎ直したときだけ(RealtimeProvider)
  staleTime: Infinity,
};

/** 会話。1ページ目が最新で、次のページほど古い */
export const messagesQuery = (workspaceId: string, channelId: string) =>
  infiniteQueryOptions({
    queryKey: [...workspaceKey(workspaceId), "messages", channelId],
    queryFn: ({ pageParam }) =>
      request<MessagePage>(
        `/api/channels/${channelId}/messages${beforeParam(pageParam)}`,
      ),
    ...paging,
  });

/** スレッド。元のメッセージと返信。1ページ目が最新 */
export const threadQuery = (workspaceId: string, parentId: string) =>
  infiniteQueryOptions({
    queryKey: [...workspaceKey(workspaceId), "threads", parentId],
    queryFn: ({ pageParam }) =>
      request<ThreadPage>(
        `/api/messages/${parentId}/replies${beforeParam(pageParam)}`,
      ),
    ...paging,
  });

/**
 * 検索(要件 M-9)。新しい順に50件。結果は開いた時点のもので、配信では変えない。
 * ワークスペースの下に置くため、キックなどでワークスペースを取り直すと、一緒に取り直される
 */
export const searchQuery = (workspaceId: string, q: string) =>
  queryOptions({
    queryKey: [...workspaceKey(workspaceId), "search", q],
    queryFn: () =>
      request<MessagePage>(
        `/api/workspaces/${workspaceId}/search?${new URLSearchParams({ q })}`,
      ),
  });

const reactionUrl =(messageId: string, emoji: string) =>
  `/api/messages/${messageId}/reactions/${encodeURIComponent(emoji)}`;

export const messagesApi = {
  /** parentId を渡すと、そのメッセージへの返信になる。attachmentIds は先にアップロードしたもの */
  create: (
    channelId: string,
    body: { body: string; parentId?: string; attachmentIds?: string[] },
  ) =>
    request<Message>(`/api/channels/${channelId}/messages`, {
      method: "POST",
      body,
    }),
  /** ファイルを1つアップロードする。送信までは、本人にしか見えない */
  upload: (channelId: string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<Attachment>(`/api/channels/${channelId}/attachments`, {
      method: "POST",
      body: form,
    });
  },
  update: (messageId: string, body: string) =>
    request<Message>(`/api/messages/${messageId}`, {
      method: "PATCH",
      body: { body },
    }),
  delete: (messageId: string) =>
    request<Message>(`/api/messages/${messageId}`, { method: "DELETE" }),
  react: (messageId: string, emoji: string) =>
    request<Message>(reactionUrl(messageId, emoji), { method: "PUT" }),
  unreact: (messageId: string, emoji: string) =>
    request<Message>(reactionUrl(messageId, emoji), { method: "DELETE" }),
};

/** 新しい順。同じ時刻ならIDで比べる(バックエンドの並び順と同じ) */
function newestFirst(a: Message, b: Message): number {
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
  return a.id < b.id ? 1 : -1;
}

/** 返事と配信は順番が前後することがある。変更番号を比べ、古い内容で上書きしない */
const newer = (current: Message, next: Message): Message =>
  next.revision >= current.revision ? next : current;

function put<Page extends MessagePage>(
  data: Pages<Page>,
  message: Message,
  isNew: boolean,
): Pages<Page> {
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

/** スレッドの上に出す、元のメッセージを変える */
const putParent = (
  data: Pages<ThreadPage>,
  message: Message,
): Pages<ThreadPage> => ({
  ...data,
  pages: data.pages.map((page) => ({
    ...page,
    parent: newer(page.parent, message),
  })),
});

/** 覚えているデータを変える。まだ取得していなければ何もしない */
function change<Page extends MessagePage>(
  queryClient: QueryClient,
  queryKey: QueryKey,
  update: (data: Pages<Page>) => Pages<Page>,
): void {
  queryClient.setQueryData<Pages<Page>>(queryKey, (data) =>
    data ? update(data) : data,
  );
  // 取得の途中だと、その結果で上書きされて消える。終わってから、もう一度反映する
  const isFetching = () =>
    queryClient.getQueryState(queryKey)?.fetchStatus === "fetching";
  if (!isFetching()) return;
  const stop = queryClient.getQueryCache().subscribe(() => {
    if (isFetching()) return;
    stop();
    change(queryClient, queryKey, update);
  });
}

/**
 * 送信の返事や配信で受け取った1件を、画面に反映する。返信はスレッドに、それ以外は会話に入れる。
 * 同じものを2回受け取っても、二重にはならない。isNew は、新しい投稿のときだけ true。
 */
export function applyMessage(
  queryClient: QueryClient,
  workspaceId: string,
  message: Message,
  isNew: boolean,
): void {
  if (message.parentId) {
    const { queryKey } = threadQuery(workspaceId, message.parentId);
    change<ThreadPage>(queryClient, queryKey, (data) =>
      put(data, message, isNew),
    );
    return;
  }
  const { queryKey } = messagesQuery(workspaceId, message.channelId);
  change<MessagePage>(queryClient, queryKey, (data) =>
    put(data, message, isNew),
  );
  change<ThreadPage>(
    queryClient,
    threadQuery(workspaceId, message.id).queryKey,
    (data) => putParent(data, message),
  );
}

/** 1件の中の、この人の名前とプロフィールを書き換える。関係なければ同じものを返す */
function renameIn(message: Message, user: UserSummary): Message {
  const isTarget = ({ id }: { id: string }) => id === user.id;
  const touched =
    isTarget(message.author) ||
    message.mentions.some(isTarget) ||
    message.reactions.some(({ users }) => users.some(isTarget));
  if (!touched) return message;
  const rename = <Person extends { id: string; displayName: string }>(
    person: Person,
  ): Person =>
    isTarget(person) ? { ...person, displayName: user.displayName } : person;
  return {
    ...message,
    author: isTarget(message.author) ? user : message.author,
    mentions: message.mentions.map(rename),
    reactions: message.reactions.map((reaction) => ({
      ...reaction,
      users: reaction.users.map(rename),
    })),
  };
}

/**
 * プロフィールの変更を、覚えている全ワークスペースの会話とスレッドに反映する。
 * メッセージは数が多いため取り直さない。投稿者、メンション、リアクションの名前を書き換える
 */
export function applyUser(queryClient: QueryClient, user: UserSummary): void {
  queryClient.setQueriesData<Pages<MessagePage | ThreadPage>>(
    {
      predicate: ({ queryKey }) =>
        queryKey[0] === "workspace" &&
        (queryKey[2] === "messages" || queryKey[2] === "threads"),
    },
    (data) =>
      data && {
        ...data,
        pages: data.pages.map((page) => ({
          ...page,
          messages: page.messages.map((message) => renameIn(message, user)),
          ...("parent" in page && { parent: renameIn(page.parent, user) }),
        })),
      },
  );
}

/** 添付ファイルを開くURL。権限はサーバーが確かめる */
export const attachmentUrl = (attachmentId: string) =>
  `/api/attachments/${attachmentId}`;
