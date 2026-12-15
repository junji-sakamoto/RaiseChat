import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { channelsQuery } from "../api/channels";
import { searchQuery } from "../api/messages";
import type { ChannelSummary, Message } from "../api/types";
import { channelLabel } from "../channels/channel-label";
import { Avatar } from "../components/Avatar";
import { QueryPending } from "../components/QueryPending";
import { searchSchema } from "../messages/message-schema";

/** 本文のうち、見せる長さ。一致した場所の前後を切り出す */
const SNIPPET_BEFORE = 40;
const SNIPPET_LENGTH = 160;

const dateTime = new Intl.DateTimeFormat("ja-JP", {
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** 検索結果の一覧(要件 M-9)。URLの ?q= の言葉で探す */
export function SearchPage() {
  const { workspaceId = "" } = useParams();
  const [searchParams] = useSearchParams();
  const parsed = searchSchema.safeParse({ q: searchParams.get("q") ?? "" });
  const q = parsed.success ? parsed.data.q : "";
  const channels = useQuery(channelsQuery(workspaceId));
  const results = useQuery({
    ...searchQuery(workspaceId, q),
    enabled: parsed.success,
  });

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <title>{`${q ? `「${q}」の検索結果` : "検索"} | RaiseChat`}</title>
      <div className="flex min-h-14 items-center border-b border-slate-200 px-4 py-2">
        <h1 className="font-bold">
          {q ? `「${q}」の検索結果` : "メッセージの検索"}
        </h1>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {!parsed.success ? (
          <p className="p-6 text-center text-slate-600">
            上の検索欄に、探したい言葉を入力してください。
          </p>
        ) : !results.data || !channels.data ? (
          <QueryPending query={results.data ? channels : results} />
        ) : results.data.messages.length === 0 ? (
          <p className="p-6 text-center text-slate-600">
            「{q}」を含むメッセージは見つかりませんでした。
          </p>
        ) : (
          <>
            <output className="block px-4 pt-3 text-sm text-slate-600">
              {results.data.hasMore
                ? "50件より多く見つかりました。新しい50件を表示しています。言葉を足して絞り込んでください。"
                : `${results.data.messages.length}件見つかりました。`}
            </output>
            <ul aria-label="検索結果" className="p-2">
              {results.data.messages.map((message) => (
                <SearchResult
                  key={message.id}
                  workspaceId={workspaceId}
                  message={message}
                  channel={channels.data.find(
                    ({ id }) => id === message.channelId,
                  )}
                  q={q}
                />
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}

function SearchResult({
  workspaceId,
  message,
  channel,
  q,
}: {
  workspaceId: string;
  message: Message;
  /** 検索の後に抜けたチャンネルでは、見つからない */
  channel: ChannelSummary | undefined;
  q: string;
}) {
  const { author, createdAt, parentId } = message;
  // 返信は、そのスレッドを開いて移動する
  const params = new URLSearchParams(
    parentId
      ? { thread: parentId, message: message.id }
      : { message: message.id },
  );
  const where = channel ? channelLabel(channel) : "参加していないチャンネル";
  return (
    <li>
      <Link
        to={`/w/${workspaceId}/c/${message.channelId}?${params}`}
        title="押すと、このメッセージの場所へ移動します"
        className="flex gap-3 rounded px-2 py-2 hover:bg-slate-100"
      >
        <Avatar user={author} />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
            <span className="font-bold">{author.displayName}</span>
            <span className="text-slate-600">
              {where}
              {parentId && " のスレッドの返信"}
            </span>
            <time dateTime={createdAt} className="text-xs text-slate-500">
              {dateTime.format(new Date(createdAt))}
            </time>
          </p>
          <p className="break-words whitespace-pre-wrap">
            {highlight(snippet(message.body, q), q)}
          </p>
        </div>
      </Link>
    </li>
  );
}

/** 長い本文は、最初に一致した場所の前後だけを切り出す */
function snippet(body: string, q: string): string {
  const text = body.replace(/\s+/g, " ").trim();
  if (text.length <= SNIPPET_LENGTH) return text;
  const index = text.toLowerCase().indexOf(q.toLowerCase());
  const start = Math.max(0, index - SNIPPET_BEFORE);
  const end = start + SNIPPET_LENGTH;
  return `${start > 0 ? "…" : ""}${text.slice(start, end)}${end < text.length ? "…" : ""}`;
}

/** 探した言葉に色を付ける。英字の大文字と小文字は区別しない(サーバーと同じ) */
function highlight(text: string, q: string): ReactNode[] {
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // 括弧で囲むと、split の結果に一致した部分も入り、奇数番目がそれになる
  return text.split(new RegExp(`(${escaped})`, "i")).map((part, index) =>
    index % 2 === 1 ? (
      <mark key={index} className="rounded bg-yellow-200 px-0.5">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}
