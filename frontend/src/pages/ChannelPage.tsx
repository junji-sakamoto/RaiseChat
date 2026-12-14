import { useQuery } from "@tanstack/react-query";
import { Navigate, useParams } from "react-router";
import { channelsQuery } from "../api/channels";
import { ChannelHeader } from "../channels/ChannelHeader";
import { QueryPending } from "../components/QueryPending";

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
      <title>{`${channel.name} | RaiseChat`}</title>
      {/* 別のチャンネルに移ったら、開いていた小さな画面を引き継がない */}
      <ChannelHeader
        key={channel.id}
        workspaceId={workspaceId}
        channel={channel}
      />
      <p className="m-auto p-6 text-center text-slate-600">
        メッセージの機能は、次のフェーズで追加します。
      </p>
    </>
  );
}
