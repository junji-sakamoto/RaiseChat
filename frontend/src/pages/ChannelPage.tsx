import { useQuery } from "@tanstack/react-query";
import { Navigate, useParams } from "react-router";
import { channelsQuery } from "../api/channels";
import { channelLabel } from "../channels/channel-label";
import { ChannelHeader } from "../channels/ChannelHeader";
import { QueryPending } from "../components/QueryPending";
import { Conversation } from "../messages/Conversation";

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
      {/* 別のチャンネルに移ったら、開いていた小さな画面を引き継がない */}
      <ChannelHeader
        key={channel.id}
        workspaceId={workspaceId}
        channel={channel}
      />
      <Conversation
        key={`conversation-${channel.id}`}
        workspaceId={workspaceId}
        channelId={channel.id}
        canSend={channel.partner?.isActive !== false}
      />
    </>
  );
}
