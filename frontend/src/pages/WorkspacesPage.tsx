import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { workspacesApi, workspacesQuery } from "../api/workspaces";
import { useUser } from "../auth/auth-context";
import { LogoutButton } from "../components/LogoutButton";
import { Modal } from "../components/Modal";
import { QueryPending } from "../components/QueryPending";
import { Field } from "../forms/Field";
import { useFormSubmit } from "../forms/use-form-submit";
import { createWorkspaceSchema } from "../workspaces/workspace-schema";

export function WorkspacesPage() {
  const user = useUser();
  const workspaces = useQuery(workspacesQuery);
  const [creating, setCreating] = useState(false);
  const { state } = useLocation() as { state: { notice?: string } | null };

  return (
    <main className="mx-auto max-w-2xl px-6 py-16">
      <title>ワークスペース | RaiseChat</title>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">ワークスペース</h1>
          <p className="mt-2 text-slate-600">
            {user.displayName}(@{user.loginId})としてログインしています。
          </p>
        </div>
        <LogoutButton />
      </div>
      {state?.notice && (
        <output className="mt-6 block rounded bg-amber-100 px-4 py-3">
          {state.notice}
        </output>
      )}

      <div className="mt-8">
        {!workspaces.data ? (
          <QueryPending query={workspaces} />
        ) : workspaces.data.length === 0 ? (
          <p className="rounded border border-dashed border-slate-300 p-6 text-slate-600">
            まだワークスペースがありません。新しく作るか、オーナーに自分のユーザーID(
            {user.loginId})を伝えて招待してもらってください。
          </p>
        ) : (
          <ul className="divide-y divide-slate-200 rounded border border-slate-200">
            {workspaces.data.map(({ id, name, isOwner }) => (
              <li key={id}>
                <Link
                  to={`/w/${id}`}
                  className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-slate-50"
                >
                  <span className="min-w-0 font-medium break-words">{name}</span>
                  {isOwner && (
                    <span className="shrink-0 text-sm text-slate-500">
                      オーナー
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
      <button
        type="button"
        onClick={() => setCreating(true)}
        className="mt-6 rounded bg-slate-900 px-4 py-2 font-medium text-white hover:bg-slate-700"
      >
        新しく作る
      </button>
      {creating && <CreateWorkspaceModal onClose={() => setCreating(false)} />}
    </main>
  );
}

function CreateWorkspaceModal({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { errors, pending, handleSubmit } = useFormSubmit(
    createWorkspaceSchema,
    async (values) => {
      const workspace = await workspacesApi.create(values);
      // 取得の途中だった古い一覧で、上書きされないようにする
      await queryClient.cancelQueries({ queryKey: workspacesQuery.queryKey });
      queryClient.setQueryData(workspacesQuery.queryKey, (list) =>
        list?.some(({ id }) => id === workspace.id)
          ? list
          : [...(list ?? []), workspace],
      );
      await navigate(`/w/${workspace.id}`);
    },
  );
  return (
    <Modal title="ワークスペースを作る" onClose={onClose}>
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <Field
          name="name"
          label="名前"
          hint="50文字まで。例: 開発チーム"
          error={errors.fields?.name}
        />
        {errors.message && (
          <p role="alert" className="text-sm text-red-700">
            {errors.message}
          </p>
        )}
        <button
          type="submit"
          disabled={pending}
          className="w-full rounded bg-slate-900 px-4 py-2 font-medium text-white hover:bg-slate-700 disabled:opacity-60"
        >
          {pending ? "作成中…" : "作る"}
        </button>
      </form>
    </Modal>
  );
}
