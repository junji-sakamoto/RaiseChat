import { useQuery, useQueryClient } from "@tanstack/react-query";
import { channelMembersQuery, channelsApi } from "../api/channels";
import type { WorkspaceMember } from "../api/types";
import { membersQuery } from "../api/workspaces";
import { Modal } from "../components/Modal";
import { QueryPending } from "../components/QueryPending";
import { useAction } from "../forms/use-action";

/** プライベートチャンネルへの招待。まだ参加していないメンバーから選ぶ */
export function InviteToChannelModal({
  workspaceId,
  channelId,
  onClose,
}: {
  workspaceId: string;
  channelId: string;
  onClose: () => void;
}) {
  const members = useQuery(membersQuery(workspaceId));
  const joined = useQuery(channelMembersQuery(workspaceId, channelId));
  const candidates =
    joined.data &&
    members.data?.filter(({ id }) => !joined.data.some((m) => m.id === id));

  return (
    <Modal title="チャンネルに招待" onClose={onClose}>
      {!candidates ? (
        <QueryPending query={members.error ? members : joined} />
      ) : candidates.length === 0 ? (
        <p className="text-slate-600">
          ワークスペースの全員が参加しています。新しい人は、先に「メンバー管理」でワークスペースに招待してください。
        </p>
      ) : (
        <ul className="max-h-96 divide-y divide-slate-200 overflow-y-auto">
          {candidates.map((member) => (
            <CandidateRow
              key={member.id}
              workspaceId={workspaceId}
              channelId={channelId}
              member={member}
            />
          ))}
        </ul>
      )}
    </Modal>
  );
}

function CandidateRow({
  workspaceId,
  channelId,
  member,
}: {
  workspaceId: string;
  channelId: string;
  member: WorkspaceMember;
}) {
  const queryClient = useQueryClient();
  const { pending, error, run } = useAction(async () => {
    await channelsApi.invite(channelId, member.id);
    await queryClient.invalidateQueries({
      queryKey: channelMembersQuery(workspaceId, channelId).queryKey,
    });
  });
  return (
    <li className="py-2">
      <div className="flex items-center justify-between gap-4">
        <p className="min-w-0 break-words">
          {member.displayName}
          <span className="ml-2 text-sm text-slate-500">@{member.loginId}</span>
        </p>
        <button
          type="button"
          onClick={run}
          disabled={pending}
          aria-label={`${member.displayName}を招待する`}
          className="shrink-0 rounded bg-slate-900 px-3 py-1 text-sm text-white hover:bg-slate-700 disabled:opacity-60"
        >
          招待する
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-1 text-sm text-red-700">
          {error}
        </p>
      )}
    </li>
  );
}
