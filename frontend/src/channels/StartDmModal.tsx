import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { addChannel, channelsApi } from "../api/channels";
import type { WorkspaceMember } from "../api/types";
import { membersQuery } from "../api/workspaces";
import { useUser } from "../auth/auth-context";
import { Modal } from "../components/Modal";
import { QueryPending } from "../components/QueryPending";
import { useAction } from "../forms/use-action";

/** DMの相手を選ぶ。すでにあるDMは、そのまま開く */
export function StartDmModal({
  workspaceId,
  onClose,
}: {
  workspaceId: string;
  onClose: () => void;
}) {
  const user = useUser();
  const members = useQuery(membersQuery(workspaceId));
  const others = members.data?.filter(({ id }) => id !== user.id);
  return (
    <Modal title="DMを始める" onClose={onClose}>
      {!others ? (
        <QueryPending query={members} />
      ) : others.length === 0 ? (
        <p className="text-slate-600">
          ほかのメンバーがいません。オーナーが招待すると、ここに表示されます。
        </p>
      ) : (
        <ul className="max-h-96 divide-y divide-slate-200 overflow-y-auto">
          {others.map((member) => (
            <PartnerRow
              key={member.id}
              workspaceId={workspaceId}
              member={member}
              onClose={onClose}
            />
          ))}
        </ul>
      )}
    </Modal>
  );
}

function PartnerRow({
  workspaceId,
  member,
  onClose,
}: {
  workspaceId: string;
  member: WorkspaceMember;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { pending, error, run } = useAction(async () => {
    const dm = await channelsApi.openDm(workspaceId, member.id);
    await addChannel(queryClient, workspaceId, dm);
    onClose();
    await navigate(`/w/${workspaceId}/c/${dm.id}`);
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
          aria-label={`${member.displayName}とのDMを開く`}
          className="shrink-0 rounded bg-slate-900 px-3 py-1 text-sm text-white hover:bg-slate-700 disabled:opacity-60"
        >
          開く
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
