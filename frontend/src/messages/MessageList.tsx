import type { InfiniteData } from "@tanstack/react-query";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Fragment,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from "react";
import { channelMembersQuery } from "../api/channels";
import { errorMessage } from "../api/client";
import { applyMessage, messagesApi } from "../api/messages";
import type { Message, MessagePage } from "../api/types";
import { QueryPending } from "../components/QueryPending";
import { MessageForm } from "./MessageForm";
import { MessageItem } from "./MessageItem";

/** 上の端まで、この長さ(px)を切ったら、過去の分を読み込む */
const LOAD_OLDER_WITHIN = 300;

const day = new Intl.DateTimeFormat("ja-JP", {
  year: "numeric",
  month: "long",
  day: "numeric",
  weekday: "short",
});

type Props = {
  workspaceId: string;
  channelId: string;
  /** 渡すと、そのメッセージのスレッドとして、返信を送る */
  parentId?: string;
  query: {
    data: InfiniteData<MessagePage, unknown> | undefined;
    hasNextPage: boolean;
    isFetching: boolean;
    isFetchingNextPage: boolean;
    isFetchNextPageError: boolean;
    error: Error | null;
    fetchNextPage: () => unknown;
    refetch: () => unknown;
  };
  /** 一覧の名前。読み上げに使う */
  label: string;
  /** 一覧の上に、いっしょに動くように置くもの */
  header?: ReactNode;
  empty?: ReactNode;
  formLabel: string;
  submitLabel: string;
  /** DMの相手がキックされると false。過去の会話だけを読める */
  canSend: boolean;
  /** 渡すと、返信のボタンと件数を表示する */
  onOpenThread?: (messageId: string) => void;
  /** 検索結果から移動してきたメッセージ。見つかるまで過去の分を読み、そこを表示して目立たせる */
  focusId?: string;
};

/** メッセージの一覧と入力欄。会話とスレッドで共通 */
export function MessageList({
  workspaceId,
  channelId,
  parentId,
  query,
  label,
  header,
  empty,
  formLabel,
  submitLabel,
  canSend,
  onOpenThread,
  focusId,
}: Props) {
  const queryClient = useQueryClient();
  const { data: members } = useQuery(
    channelMembersQuery(workspaceId, channelId),
  );
  const { data, hasNextPage, isFetching, isFetchNextPageError } = query;
  const scroller = useRef<HTMLDivElement>(null);
  const messages = useMemo(
    () => data?.pages.flatMap((page) => page.messages).reverse(),
    [data],
  );
  const handleChange = useCallback(
    (message: Message) => applyMessage(queryClient, workspaceId, message, false),
    [queryClient, workspaceId],
  );

  // 取得中に次を頼むと、つなぎ直した後の取り直しが中止されるため、終わるまで待つ
  const loadOlder = () => {
    if (hasNextPage && !isFetching) void query.fetchNextPage();
  };

  // 検索結果から来たメッセージ。読み込んだ中になければ、過去の分を続けて読む
  const isFocusLoaded =
    !!focusId && !!messages?.some(({ id }) => id === focusId);
  const isSearching = !!focusId && !!messages && !isFocusLoaded && hasNextPage;
  const isFocusMissing =
    !!focusId && !!messages && !isFocusLoaded && !hasNextPage;
  const { fetchNextPage } = query;
  useEffect(() => {
    // 読み込みに失敗したら止める。「過去のメッセージを読み込む」で続けられる
    if (isSearching && !isFetching && !isFetchNextPageError) {
      void fetchNextPage();
    }
  }, [isSearching, isFetching, isFetchNextPageError, fetchNextPage]);
  // 見つかったら、一度だけその位置へ動かす。その後は自由に読めるようにする
  const scrolledTo = useRef<string>(undefined);
  useEffect(() => {
    if (!isFocusLoaded || scrolledTo.current === focusId) return;
    scrolledTo.current = focusId;
    scroller.current
      ?.querySelector(`[data-message-id="${focusId}"]`)
      ?.scrollIntoView({ block: "center" });
  }, [isFocusLoaded, focusId]);
  function handleScroll() {
    const element = scroller.current;
    if (!element || isFetchNextPageError) return;
    // 下の端が0で、上へ動かすほどマイナスになる(flex-col-reverse)
    const aboveTop =
      element.scrollHeight - element.clientHeight + element.scrollTop;
    if (aboveTop < LOAD_OLDER_WITHIN) loadOlder();
  }

  return (
    <>
      {/* 上下を逆にした箱は、下の端を基準に位置を保つ。最新が見えた状態で開き、
          上に過去の分を足しても、読んでいる場所が動かない */}
      <div
        ref={scroller}
        onScroll={handleScroll}
        className="flex min-h-0 flex-1 flex-col-reverse overflow-y-auto"
      >
        {!messages ? (
          <div className="mb-auto">
            <QueryPending query={query} />
          </div>
        ) : messages.length === 0 && empty ? (
          empty
        ) : (
          // スレッドは、件数が少なくても上から並べる
          <div className={parentId ? "mb-auto py-2" : "py-2"}>
            {header}
            {hasNextPage && (
              <div className="p-2 text-center text-sm">
                {isFetchNextPageError && (
                  <p role="alert" className="mb-2 text-red-700">
                    {errorMessage(query.error)}
                  </p>
                )}
                <button
                  type="button"
                  onClick={loadOlder}
                  disabled={isFetching}
                  className="rounded border border-slate-300 px-3 py-1 hover:bg-slate-100 disabled:opacity-60"
                >
                  {query.isFetchingNextPage
                    ? "読み込んでいます"
                    : "過去のメッセージを読み込む"}
                </button>
              </div>
            )}
            {isSearching && (
              <output className="block p-2 text-center text-sm text-slate-600">
                検索したメッセージを探しています
              </output>
            )}
            {isFocusMissing && (
              <p
                role="alert"
                className="mx-4 my-2 rounded bg-amber-100 p-2 text-sm text-amber-900"
              >
                検索したメッセージが見つかりませんでした。削除されたか、移動できない場所にある可能性があります。
              </p>
            )}
            <ol aria-label={label}>
              {messages.map((message, index) => {
                const date = day.format(new Date(message.createdAt));
                const previous = messages[index - 1];
                const isFirstOfDay =
                  !previous || day.format(new Date(previous.createdAt)) !== date;
                return (
                  <Fragment key={message.id}>
                    {isFirstOfDay && (
                      <li className="flex items-center gap-3 px-4 py-2 text-xs text-slate-500 before:h-px before:flex-1 before:bg-slate-200 after:h-px after:flex-1 after:bg-slate-200">
                        {date}
                      </li>
                    )}
                    <MessageItem
                      message={message}
                      members={members}
                      onChange={handleChange}
                      onOpenThread={onOpenThread}
                      highlighted={message.id === focusId}
                    />
                  </Fragment>
                );
              })}
            </ol>
          </div>
        )}
      </div>
      <div className="border-t border-slate-200 p-3">
        {canSend ? (
          <MessageForm
            label={formLabel}
            submitLabel={submitLabel}
            members={members}
            channelId={channelId}
            onSubmit={async (body, attachmentIds) => {
              const message = await messagesApi.create(channelId, {
                body,
                parentId,
                attachmentIds,
              });
              applyMessage(queryClient, workspaceId, message, true);
              // 過去の分を見ていても、送ったものが見える位置に戻す
              if (scroller.current) scroller.current.scrollTop = 0;
            }}
          />
        ) : (
          <p className="text-sm text-slate-600">
            相手がこのワークスペースのメンバーではなくなったため、送信できません。再び招待された後に「DMを始める」から開くと、再開できます。
          </p>
        )}
      </div>
    </>
  );
}
