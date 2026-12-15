import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { WorkspaceMember } from "../api/types";
import { membersQuery, workspacesApi } from "../api/workspaces";
import { Avatar, StatusEmoji } from "../components/Avatar";
import { Modal } from "../components/Modal";
import { QueryPending } from "../components/QueryPending";
import { Field } from "../forms/Field";
import { useAction } from "../forms/use-action";
import { useFormSubmit } from "../forms/use-form-submit";
import { inviteMemberSchema } from "./workspace-schema";

/** 招待とキック。オーナーにだけ表示する(権限はサーバーでも確認する) */
export function MembersModal({
  workspaceId,
  onClose,
}: {
  workspaceId: string;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const members = useQuery(membersQuery(workspaceId));
  const [invited, setInvited] = useState<string>();
  const refresh = () =>
    queryClient.invalidateQueries({
      queryKey: membersQuery(workspaceId).queryKey,
    });
  const { errors, pending, handleSubmit } = useFormSubmit(
    inviteMemberSchema,
    async (values, form) => {
      setInvited(undefined);
      await workspacesApi.invite(workspaceId, values);
      form.reset();
      setInvited(values.loginId);
      void refresh();
    },
  );

  return (
    <Modal title="メンバー管理" onClose={onClose}>
      <form onSubmit={handleSubmit} noValidate className="space-y-3">
        <Field
          name="loginId"
          label="招待する人のユーザーID"
          hint="登録済みの人だけを招待できます"
          error={errors.fields?.loginId}
        />
        {errors.message && (
          <p role="alert" className="text-sm text-red-700">
            {errors.message}
          </p>
        )}
        {invited && (
          <output className="block text-sm text-green-800">
            @{invited} を招待しました
          </output>
        )}
        <button
          type="submit"
          disabled={pending}
          className="rounded bg-slate-900 px-4 py-2 font-medium text-white hover:bg-slate-700 disabled:opacity-60"
        >
          招待する
        </button>
      </form>

      <h3 className="mt-6 text-sm font-medium">
        メンバー{members.data && ` ${members.data.length}人`}
      </h3>
      {members.data ? (
        <ul className="mt-2 max-h-72 divide-y divide-slate-200 overflow-y-auto">
          {members.data.map((member) => (
            <MemberRow
              key={member.id}
              member={member}
              onKick={async () => {
                await workspacesApi.kick(workspaceId, member.id);
                setInvited(undefined);
                await refresh();
              }}
            />
          ))}
        </ul>
      ) : (
        <QueryPending query={members} />
      )}
    </Modal>
  );
}

function MemberRow({
  member,
  onKick,
}: {
  member: WorkspaceMember;
  onKick: () => Promise<void>;
}) {
  const [confirming, setConfirming] = useState(false);
  const { pending, error, run } = useAction(onKick);

  return (
    <li className="py-2">
      <div className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar user={member} />
          <p className="min-w-0 break-words">
            {member.displayName} <StatusEmoji user={member} />
            <span className="ml-2 text-sm text-slate-500">
              @{member.loginId}
            </span>
          </p>
        </div>
        {member.isOwner ? (
          <span className="shrink-0 text-sm text-slate-500">オーナー</span>
        ) : (
          !confirming && (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              aria-label={`${member.displayName}をキック`}
              title="このワークスペースから外します。確認画面が出ます"
              className="shrink-0 rounded border border-red-300 px-3 py-1 text-sm text-red-700 hover:bg-red-50"
            >
              キック
            </button>
          )
        )}
      </div>
      {confirming && (
        <div className="mt-2 rounded bg-red-50 p-3 text-sm">
          <p>
            {member.displayName}
            さんは、このワークスペースをすぐに見られなくなります。過去の発言は残ります。
          </p>
          {error && (
            <p role="alert" className="mt-2 text-red-700">
              {error}
            </p>
          )}
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={run}
              disabled={pending}
              className="rounded bg-red-700 px-3 py-1 text-white hover:bg-red-800 disabled:opacity-60"
            >
              キックする
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              disabled={pending}
              className="rounded border border-slate-300 bg-white px-3 py-1 hover:bg-slate-100"
            >
              やめる
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
