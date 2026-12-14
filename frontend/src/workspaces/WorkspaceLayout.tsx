import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, Navigate, NavLink, Outlet, useNavigate, useParams } from "react-router";
import type { WorkspaceSummary } from "../api/types";
import { channelsQuery } from "../api/channels";
import { workspacesQuery } from "../api/workspaces";
import { useUser } from "../auth/auth-context";
import { BrowseChannelsModal } from "../channels/BrowseChannelsModal";
import { CreateChannelModal } from "../channels/CreateChannelModal";
import { LogoutButton } from "../components/LogoutButton";
import { QueryPending } from "../components/QueryPending";
import { MembersModal } from "./MembersModal";

/** チャット画面の枠組み(docs/02-screens.md の3)。中央には、開いているチャンネルを表示する */
export function WorkspaceLayout() {
  const { workspaceId } = useParams();
  const user = useUser();
  const workspaces = useQuery(workspacesQuery);
  const workspace = workspaces.data?.find(({ id }) => id === workspaceId);

  if (!workspaces.data) return <QueryPending query={workspaces} />;
  if (!workspace) {
    // キックされたとき、URLが違うとき
    const notice =
      "開こうとしたワークスペースは、見つからないか、メンバーではありません。";
    return <Navigate to="/workspaces" replace state={{ notice }} />;
  }
  return (
    <div className="flex h-dvh flex-col">
      <header className="flex items-center justify-between gap-4 border-b border-slate-200 px-4 py-2">
        <Link to="/workspaces" className="text-lg font-bold">
          RaiseChat
        </Link>
        <div className="flex min-w-0 items-center gap-4">
          <span className="truncate text-sm">{user.displayName}</span>
          <LogoutButton />
        </div>
      </header>
      {/* 切り替えたら、開いていた小さな画面などを引き継がない */}
      <div key={workspace.id} className="flex min-h-0 flex-1">
        <Sidebar workspace={workspace} workspaces={workspaces.data} />
        <main className="flex min-w-0 flex-1 flex-col">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

function Sidebar({
  workspace,
  workspaces,
}: {
  workspace: WorkspaceSummary;
  workspaces: WorkspaceSummary[];
}) {
  const navigate = useNavigate();
  const channels = useQuery(channelsQuery(workspace.id));
  const [modal, setModal] = useState<"members" | "browse" | "create">();
  const close = () => setModal(undefined);

  return (
    <nav
      aria-label="ワークスペース"
      className="flex w-64 shrink-0 flex-col overflow-y-auto border-r border-slate-200 bg-slate-100"
    >
      <div className="space-y-2 border-b border-slate-200 p-3 text-sm">
        <select
          aria-label="ワークスペースの切り替え"
          value={workspace.id}
          onChange={(event) => void navigate(`/w/${event.target.value}`)}
          className="w-full rounded border border-slate-300 bg-white px-2 py-2 text-base font-bold"
        >
          {workspaces.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
        <div className="flex justify-between gap-2">
          <Link to="/workspaces" className="text-blue-700 underline">
            一覧と新規作成
          </Link>
          {workspace.isOwner && (
            <button
              type="button"
              onClick={() => setModal("members")}
              className="text-blue-700 underline"
            >
              メンバー管理
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 px-3 pt-4 text-sm">
        <h2 className="font-medium text-slate-600">チャンネル</h2>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => setModal("browse")}
            aria-label="チャンネルを探す"
            className="text-blue-700 underline"
          >
            探す
          </button>
          {workspace.isOwner && (
            <button
              type="button"
              onClick={() => setModal("create")}
              aria-label="チャンネルを作る"
              className="text-blue-700 underline"
            >
              作成
            </button>
          )}
        </div>
      </div>
      {channels.data ? (
        <ul className="p-2">
          {channels.data.map(({ id, name, type }) => (
            <li key={id}>
              <NavLink
                to={`/w/${workspace.id}/c/${id}`}
                className={({ isActive }) =>
                  `block truncate rounded px-2 py-1 ${isActive ? "bg-slate-800 text-white" : "hover:bg-slate-200"}`
                }
              >
                {type === "PRIVATE" ? "🔒" : "#"} {name}
              </NavLink>
            </li>
          ))}
        </ul>
      ) : (
        <QueryPending query={channels} />
      )}
      {modal === "members" && (
        <MembersModal workspaceId={workspace.id} onClose={close} />
      )}
      {modal === "browse" && (
        <BrowseChannelsModal workspaceId={workspace.id} onClose={close} />
      )}
      {modal === "create" && (
        <CreateChannelModal workspaceId={workspace.id} onClose={close} />
      )}
    </nav>
  );
}
