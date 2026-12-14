import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router";
import { addChannel, browseQuery, channelsApi } from "../api/channels";
import type { BrowseChannel } from "../api/types";
import { Modal } from "../components/Modal";
import { QueryPending } from "../components/QueryPending";
import { useAction } from "../forms/use-action";

/** パブリックチャンネルの一覧と参加 */
export function BrowseChannelsModal({
  workspaceId,
  onClose,
}: {
  workspaceId: string;
  onClose: () => void;
}) {
  const channels = useQuery(browseQuery(workspaceId));
  return (
    <Modal title="チャンネルを探す" onClose={onClose}>
      {channels.data ? (
        <ul className="max-h-96 divide-y divide-slate-200 overflow-y-auto">
          {channels.data.map((channel) => (
            <ChannelRow
              key={channel.id}
              workspaceId={workspaceId}
              channel={channel}
              onClose={onClose}
            />
          ))}
        </ul>
      ) : (
        <QueryPending query={channels} />
      )}
    </Modal>
  );
}

function ChannelRow({
  workspaceId,
  channel,
  onClose,
}: {
  workspaceId: string;
  channel: BrowseChannel;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const path = `/w/${workspaceId}/c/${channel.id}`;
  const { pending, error, run } = useAction(async () => {
    await addChannel(
      queryClient,
      workspaceId,
      await channelsApi.join(channel.id),
    );
    onClose();
    await navigate(path);
  });

  return (
    <li className="py-2">
      <div className="flex items-center justify-between gap-4">
        <span className="min-w-0 break-words"># {channel.name}</span>
        {channel.joined ? (
          <Link
            to={path}
            onClick={onClose}
            aria-label={`${channel.name}を開く`}
            className="shrink-0 px-3 py-1 text-sm text-blue-700 underline"
          >
            参加中・開く
          </Link>
        ) : (
          <button
            type="button"
            onClick={run}
            disabled={pending}
            aria-label={`${channel.name}に参加する`}
            className="shrink-0 rounded bg-slate-900 px-3 py-1 text-sm text-white hover:bg-slate-700 disabled:opacity-60"
          >
            参加する
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-1 text-sm text-red-700">
          {error}
        </p>
      )}
    </li>
  );
}
