import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  channelMembersQuery,
  channelsApi,
  removeChannel,
} from "../api/channels";
import type { ChannelSummary } from "../api/types";
import { workspacesQuery } from "../api/workspaces";
import { Modal } from "../components/Modal";
import { useAction } from "../forms/use-action";
import { channelLabel } from "./channel-label";
import { InviteToChannelModal } from "./InviteToChannelModal";

/** チャンネル名、参加者の人数と、オーナー用の操作(権限はサーバーでも確認する)。DMは相手の名前だけ */
export function ChannelHeader({
  workspaceId,
  channel,
}: {
  workspaceId: string;
  channel: ChannelSummary;
}) {
  const isDm = channel.type === "DM";
  const members = useQuery({
    ...channelMembersQuery(workspaceId, channel.id),
    enabled: !isDm,
  });
  const { data: isOwner } = useQuery({
    ...workspacesQuery,
    select: (list) => list.find(({ id }) => id === workspaceId)?.isOwner,
  });
  const [modal, setModal] = useState<"invite" | "delete">();
  const close = () => setModal(undefined);
  const button =
    "rounded border border-slate-300 px-3 py-1 text-sm hover:bg-slate-100";

  return (
    // 狭い幅でボタンが入りきらないときは、次の行へ折り返す
    <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-slate-200 px-4 py-2">
      <h1 className="min-w-0 font-bold break-words">
        {channelLabel(channel)}
        {channel.partner && (
          <span className="ml-2 text-sm font-normal text-slate-500">
            @{channel.partner.loginId}
          </span>
        )}
      </h1>
      <div className="flex shrink-0 items-center gap-2">
        {members.data && !isDm && (
          <span
            title="このチャンネルに参加している人数"
            className="text-sm text-slate-600"
          >
            参加者 {members.data.length}人
          </span>
        )}
        {isOwner && channel.type === "PRIVATE" && (
          <button
            type="button"
            onClick={() => setModal("invite")}
            title="このプライベートチャンネルに、メンバーを招待します"
            className={button}
          >
            招待
          </button>
        )}
        {isOwner && !channel.isDefault && !isDm && (
          <button
            type="button"
            onClick={() => setModal("delete")}
            title="このチャンネルを、中のメッセージごと削除します。確認画面が出ます"
            className={`${button} text-red-700`}
          >
            削除
          </button>
        )}
      </div>
      {modal === "invite" && (
        <InviteToChannelModal
          workspaceId={workspaceId}
          channelId={channel.id}
          onClose={close}
        />
      )}
      {modal === "delete" && (
        <DeleteChannelModal
          workspaceId={workspaceId}
          channel={channel}
          onClose={close}
        />
      )}
    </div>
  );
}

function DeleteChannelModal({
  workspaceId,
  channel,
  onClose,
}: {
  workspaceId: string;
  channel: ChannelSummary;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { pending, error, run } = useAction(async () => {
    await channelsApi.delete(channel.id);
    removeChannel(queryClient, workspaceId, channel.id);
  });
  return (
    <Modal title="チャンネルを削除" onClose={onClose}>
      <p className="break-words">
        「{channel.name}
        」を削除します。中のメッセージもすべて消え、元に戻せません。
      </p>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
      <button
        type="button"
        onClick={run}
        disabled={pending}
        className="mt-4 rounded bg-red-700 px-4 py-2 font-medium text-white hover:bg-red-800 disabled:opacity-60"
      >
        削除する
      </button>
    </Modal>
  );
}
