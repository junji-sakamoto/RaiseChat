import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Navigate, useParams } from "react-router";
import { channelsQuery } from "../api/channels";
import type { ChannelSummary } from "../api/types";
import { channelLabel } from "../channels/channel-label";
import { ChannelHeader } from "../channels/ChannelHeader";
import { QueryPending } from "../components/QueryPending";
import { Conversation } from "../messages/Conversation";
import { ThreadPanel } from "../messages/ThreadPanel";

/** 中央の会話。URLにチャンネルがないときや、参加していないときは general へ移動する */
export function ChannelPage() {
  const { workspaceId = "", channelId } = useParams();
  const channels = useQuery(channelsQuery(workspaceId));
  if (!channels.data) return <QueryPending query={channels} />;

  const channel = channels.data.find(({ id }) => id === channelId);
  if (!channel) {
    const general = channels.data.find(({ isDefault }) => isDefault);
    return general ? (
      <Navigate to={`/w/${workspaceId}/c/${general.id}`} replace />
    ) : null;
  }
  return (
    <>
      <title>{`${channelLabel(channel)} | RaiseChat`}</title>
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
  const [threadId, setThreadId] = useState<string>();
  const shared = {
    workspaceId,
    channelId: channel.id,
    canSend: channel.partner?.isActive !== false,
  };
  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">
        <ChannelHeader workspaceId={workspaceId} channel={channel} />
        <Conversation {...shared} onOpenThread={setThreadId} />
      </div>
      {threadId && (
        <ThreadPanel
          key={threadId}
          {...shared}
          parentId={threadId}
          onClose={() => setThreadId(undefined)}
        />
      )}
    </div>
  );
}
