import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Navigate, useParams, useSearchParams } from "react-router";
import { channelsQuery } from "../api/channels";
import type { ChannelSummary } from "../api/types";
import { channelLabel } from "../channels/channel-label";
import { ChannelHeader } from "../channels/ChannelHeader";
import { notify } from "../channels/unread";
import { usePageVisible } from "../channels/use-page-visible";
import { QueryPending } from "../components/QueryPending";
import { Conversation } from "../messages/Conversation";
import { ThreadPanel } from "../messages/ThreadPanel";

/** 中央の会話。URLにチャンネルがないときや、参加していないときは general へ移動する */
export function ChannelPage() {
  const { workspaceId = "", channelId } = useParams();
  const channels = useQuery(channelsQuery(workspaceId));
  const visible = usePageVisible();
  if (!channels.data) return <QueryPending query={channels} />;

  const channel = channels.data.find(({ id }) => id === channelId);
  if (!channel) {
    const general = channels.data.find(({ isDefault }) => isDefault);
    return general ? (
      <Navigate to={`/w/${workspaceId}/c/${general.id}`} replace />
    ) : null;
  }
  const total = channels.data.reduce(
    (sum, item) => sum + notify(item, visible && item === channel).count,
    0,
  );
  return (
    <>
      <title>{`${total > 0 ? `(${total}) ` : ""}${channelLabel(channel)} | RaiseChat`}</title>
      {/* 別のチャンネルに移ったら、開いていた小さな画面やスレッドを引き継がない */}
      <ChannelView
        key={channel.id}
        workspaceId={workspaceId}
        channel={channel}
      />
    </>
  );
}

/** 会話と、開いていればその右にスレッド */
function ChannelView({
  workspaceId,
  channel,
}: {
  workspaceId: string;
  channel: ChannelSummary;
}) {
  // 検索結果から来たときの移動先。?message=ID、返信なら ?thread=元のID&message=ID
  const [searchParams, setSearchParams] = useSearchParams();
  const [focus] = useState(() => ({
    message: searchParams.get("message") ?? undefined,
    thread: searchParams.get("thread") ?? undefined,
  }));
  const [threadId, setThreadId] = useState(focus.thread);
  // 読んだらURLから外す。再読み込みで、何度も同じ場所へ移動しないように
  useEffect(() => {
    if (searchParams.has("message") || searchParams.has("thread")) {
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);
  const shared = {
    workspaceId,
    channelId: channel.id,
    canSend: channel.partner?.isActive !== false,
  };
  // 開いているスレッドの分は、すぐ既読になる
  const mentions = channel.threadMentions.filter(
    ({ parentId }) => parentId !== threadId,
  );
  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">
        <ChannelHeader workspaceId={workspaceId} channel={channel} />
        {mentions.length > 0 && (
          <div className="flex items-center justify-between gap-4 bg-amber-100 px-4 py-2 text-sm text-amber-900">
            <output>
              スレッドに、あなた宛てのメンションが
              {mentions.reduce((sum, { count }) => sum + count, 0)}件あります
            </output>
            <button
              type="button"
              onClick={() => setThreadId(mentions[0].parentId)}
              aria-label="メンションのあるスレッドを開く"
              title="あなた宛てのメンションがあるスレッドを開きます"
              className="shrink-0 font-medium underline"
            >
              開く
            </button>
          </div>
        )}
        {/* 返信へ移動するときは、会話では元のメッセージを目立たせる */}
        <Conversation
          {...shared}
          onOpenThread={setThreadId}
          focusId={focus.thread ?? focus.message}
        />
      </div>
      {threadId && (
        <ThreadPanel
          key={threadId}
          {...shared}
          parentId={threadId}
          focusId={threadId === focus.thread ? focus.message : undefined}
          onClose={() => setThreadId(undefined)}
        />
      )}
    </div>
  );
}
