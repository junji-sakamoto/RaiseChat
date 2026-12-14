import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useCallback, useMemo, useRef } from "react";
import { errorMessage } from "../api/client";
import { applyMessage, messagesApi, messagesQuery } from "../api/messages";
import type { Message } from "../api/types";
import { useUser } from "../auth/auth-context";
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

/** 会話と入力欄 */
export function Conversation({
  workspaceId,
  channelId,
  canSend,
}: {
  workspaceId: string;
  channelId: string;
  /** DMの相手がキックされると false。過去の会話だけを読める */
  canSend: boolean;
}) {
  const user = useUser();
  const queryClient = useQueryClient();
  const query = useInfiniteQuery(messagesQuery(workspaceId, channelId));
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
        ) : messages.length === 0 ? (
          <p className="m-auto p-6 text-center text-slate-600">
            まだメッセージがありません。最初のメッセージを送ってみましょう。
          </p>
        ) : (
          <div className="py-2">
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
            <ol aria-label="メッセージ">
              {messages.map((message, index) => {
                const date = day.format(new Date(message.createdAt));
                const previous = messages[index - 1];
                const isFirstOfDay =
                  !previous ||
                  day.format(new Date(previous.createdAt)) !== date;
                return (
                  <Fragment key={message.id}>
                    {isFirstOfDay && (
                      <li className="flex items-center gap-3 px-4 py-2 text-xs text-slate-500 before:h-px before:flex-1 before:bg-slate-200 after:h-px after:flex-1 after:bg-slate-200">
                        {date}
                      </li>
                    )}
                    <MessageItem
                      message={message}
                      isMine={message.author.id === user.id}
                      onChange={handleChange}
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
            label="メッセージを入力"
            submitLabel="送信"
            onSubmit={async (body) => {
              const message = await messagesApi.create(channelId, body);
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
