import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import {
  Link,
  Navigate,
  NavLink,
  Outlet,
  useLocation,
  useMatch,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router";
import { searchSchema } from "../messages/message-schema";
import type { ChannelSummary, WorkspaceSummary } from "../api/types";
import { channelsQuery } from "../api/channels";
import { workspacesQuery } from "../api/workspaces";
import { useUser } from "../auth/auth-context";
import { BrowseChannelsModal } from "../channels/BrowseChannelsModal";
import { channelLabel } from "../channels/channel-label";
import { CreateChannelModal } from "../channels/CreateChannelModal";
import { StartDmModal } from "../channels/StartDmModal";
import { notify } from "../channels/unread";
import { usePageVisible } from "../channels/use-page-visible";
import { Avatar, StatusEmoji } from "../components/Avatar";
import { LogoutButton } from "../components/LogoutButton";
import { QueryPending } from "../components/QueryPending";
import { ProfileModal } from "../profile/ProfileModal";
import { MembersModal } from "./MembersModal";

/** チャット画面の枠組み(docs/02-screens.md の3)。中央には、開いているチャンネルを表示する */
export function WorkspaceLayout() {
  const { workspaceId } = useParams();
  const workspaces = useQuery(workspacesQuery);
  const workspace = workspaces.data?.find(({ id }) => id === workspaceId);
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  // 別の画面へ移ったら(チャンネルを選んだときなど)、メニューを閉じる
  const { pathname } = useLocation();
  const [shownPath, setShownPath] = useState(pathname);
  if (shownPath !== pathname) {
    setShownPath(pathname);
    setMenuOpen(false);
  }
  useEffect(() => {
    if (!menuOpen) return;
    const handleKey = (event: KeyboardEvent) => {
      // メニューから開いた小さな画面があるときは、その画面だけを閉じる
      if (event.key === "Escape" && !document.querySelector("dialog[open]")) {
        closeMenu();
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [menuOpen, closeMenu]);

  if (!workspaces.data) return <QueryPending query={workspaces} />;
  if (!workspace) {
    // キックされたとき、URLが違うとき
    const notice =
      "開こうとしたワークスペースは、見つからないか、メンバーではありません。";
    return <Navigate to="/workspaces" replace state={{ notice }} />;
  }
  return (
    <div className="flex h-dvh flex-col">
      <header className="flex items-center justify-between gap-2 border-b border-slate-200 px-2 py-2 sm:gap-4 sm:px-4">
        <div className="flex shrink-0 items-center gap-2">
          {/* スマホの幅では、左の一覧をこのボタンで開く */}
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="メニューを開く"
            aria-expanded={menuOpen}
            aria-controls="workspace-menu"
            title="チャンネルとDMの一覧を開きます"
            className="rounded border border-slate-300 px-2 py-1 md:hidden"
          >
            <span aria-hidden="true">☰</span>
          </button>
          <Link to="/workspaces" className="hidden text-lg font-bold sm:block">
            RaiseChat
          </Link>
        </div>
        <SearchForm workspaceId={workspace.id} />
        <div className="flex min-w-0 shrink-0 items-center gap-1 sm:gap-4">
          <ProfileButton />
          <LogoutButton />
        </div>
      </header>
      {/* 切り替えたら、開いていた小さな画面などを引き継がない */}
      <div key={workspace.id} className="flex min-h-0 flex-1">
        {menuOpen && (
          // 一覧の外側を押すと閉じる。キーボードでは Esc か「閉じる」ボタンで閉じる
          <div
            aria-hidden="true"
            onClick={closeMenu}
            className="fixed inset-0 z-30 bg-slate-900/50 md:hidden"
          />
        )}
        <Sidebar
          workspace={workspace}
          workspaces={workspaces.data}
          menuOpen={menuOpen}
          onCloseMenu={closeMenu}
        />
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
  menuOpen,
  onCloseMenu,
}: {
  workspace: WorkspaceSummary;
  workspaces: WorkspaceSummary[];
  /** スマホの幅で、画面に重ねて開いているか。広い幅では、いつも横に表示する */
  menuOpen: boolean;
  onCloseMenu: () => void;
}) {
  const navigate = useNavigate();
  const channels = useQuery(channelsQuery(workspace.id));
  const [modal, setModal] = useState<"members" | "browse" | "create" | "dm">();
  const close = () => setModal(undefined);

  return (
    <nav
      id="workspace-menu"
      aria-label="ワークスペース"
      className={`${menuOpen ? "fixed inset-y-0 left-0 z-40 flex w-72 max-w-[85vw] shadow-xl" : "hidden"} shrink-0 flex-col overflow-y-auto border-r border-slate-200 bg-slate-100 md:static md:z-auto md:flex md:w-64 md:max-w-none md:shadow-none`}
    >
      <div className="space-y-2 border-b border-slate-200 p-3 text-sm">
        <div className="flex justify-end md:hidden">
          <button
            type="button"
            onClick={onCloseMenu}
            aria-label="メニューを閉じる"
            title="一覧を閉じます。Escキーでも閉じられます"
            className="rounded px-2 py-1 text-slate-600 hover:bg-slate-200"
          >
            閉じる
          </button>
        </div>
        <select
          aria-label="ワークスペースの切り替え"
          title="参加しているワークスペースを切り替えます"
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
          <Link
            to="/workspaces"
            title="ワークスペースの一覧を開きます。新しく作ることもできます"
            className="text-blue-700 underline"
          >
            一覧と新規作成
          </Link>
          {workspace.isOwner && (
            <button
              type="button"
              onClick={() => setModal("members")}
              title="メンバーの招待とキックができます(オーナーだけ)"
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
            title="参加できる公開チャンネルを探して、参加します"
            className="text-blue-700 underline"
          >
            探す
          </button>
          {workspace.isOwner && (
            <button
              type="button"
              onClick={() => setModal("create")}
              aria-label="チャンネルを作る"
              title="新しいチャンネルを作ります(オーナーだけ)"
              className="text-blue-700 underline"
            >
              作成
            </button>
          )}
        </div>
      </div>
      {channels.data ? (
        <ChannelLinks
          workspaceId={workspace.id}
          onSelect={onCloseMenu}
          channels={channels.data.filter(({ type }) => type !== "DM")}
        />
      ) : (
        <QueryPending query={channels} />
      )}

      <div className="flex items-center justify-between gap-2 px-3 pt-4 text-sm">
        <h2 className="font-medium text-slate-600">DM</h2>
        <button
          type="button"
          onClick={() => setModal("dm")}
          aria-label="DMを始める"
          title="メンバーを選んで、1対1のメッセージを始めます"
          className="text-blue-700 underline"
        >
          始める
        </button>
      </div>
      {channels.data && !channels.data.some(({ type }) => type === "DM") ? (
        <p className="px-4 py-2 text-sm text-slate-500">
          まだDMはありません。「始める」から相手を選べます。
        </p>
      ) : (
        <ChannelLinks
          workspaceId={workspace.id}
          onSelect={onCloseMenu}
          channels={channels.data?.filter(({ type }) => type === "DM") ?? []}
        />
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
      {modal === "dm" && (
        <StartDmModal workspaceId={workspace.id} onClose={close} />
      )}
    </nav>
  );
}

function ChannelLinks({
  workspaceId,
  channels,
  onSelect,
}: {
  workspaceId: string;
  channels: ChannelSummary[];
  /** 選んだとき。スマホの幅では、開いているチャンネルを選んでもメニューを閉じる */
  onSelect: () => void;
}) {
  const { channelId } = useParams();
  const visible = usePageVisible();
  return (
    <ul className="p-2">
      {channels.map((channel) => {
        const isDm = channel.type === "DM";
        const { hasUnread, count } = notify(
          channel,
          visible && channel.id === channelId,
        );
        return (
          <li key={channel.id}>
            <NavLink
              to={`/w/${workspaceId}/c/${channel.id}`}
              onClick={onSelect}
              className={({ isActive }) =>
                `flex items-center justify-between gap-2 rounded px-2 py-1 ${isActive ? "bg-slate-800 text-white" : "hover:bg-slate-200"} ${hasUnread ? "font-bold" : ""}`
              }
            >
              <span className="truncate">{channelLabel(channel)}</span>
              {count > 0 ? (
                <span
                  title={
                    isDm ? `未読${count}件` : `あなた宛てのメンション${count}件`
                  }
                  className="shrink-0 rounded-full bg-red-700 px-2 text-xs leading-5 text-white"
                >
                  <span aria-hidden="true">{isDm ? count : `@${count}`}</span>
                  <span className="sr-only">
                    {isDm ? `未読${count}件` : `メンション${count}件`}
                  </span>
                </span>
              ) : (
                hasUnread && <span className="sr-only">未読あり</span>
              )}
            </NavLink>
          </li>
        );
      })}
    </ul>
  );
}

/** 上の帯の検索欄。送ると検索結果の画面へ移動する。結果の画面では、探した言葉を入れておく */
function SearchForm({ workspaceId }: { workspaceId: string }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isSearchPage = useMatch("/w/:workspaceId/search") !== null;
  const current = isSearchPage ? (searchParams.get("q") ?? "") : "";
  // 移動して言葉が変わったら、欄の中身も入れ替える
  const [shown, setShown] = useState(current);
  const [value, setValue] = useState(current);
  const [error, setError] = useState<string>();
  if (shown !== current) {
    setShown(current);
    setValue(current);
    setError(undefined);
  }

  return (
    <search className="relative min-w-0 max-w-md flex-1">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const parsed = searchSchema.safeParse({ q: value });
          if (!parsed.success) {
            setError(parsed.error.issues[0]?.message);
            return;
          }
          setError(undefined);
          void navigate(
            `/w/${workspaceId}/search?${new URLSearchParams({ q: parsed.data.q })}`,
          );
        }}
        className="flex gap-2"
      >
        <div className="relative min-w-0 flex-1">
          {/* 虫めがねの印。見た目だけで、読み上げには不要 */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-sm"
          >
            🔍
          </span>
          <input
            type="search"
            aria-label="メッセージを検索"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "search-error" : undefined}
            title="参加しているチャンネルとDMのメッセージを、言葉で探します。Enterか「検索」ボタンで探します"
            placeholder="メッセージを検索"
            maxLength={100}
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
              setError(undefined);
            }}
            className="w-full rounded border border-slate-400 py-1.5 pr-3 pl-9"
          />
        </div>
        <button
          type="submit"
          title="入力した言葉でメッセージを探します"
          className="shrink-0 rounded bg-slate-800 px-2 py-1.5 text-sm sm:px-3 font-medium text-white hover:bg-slate-700"
        >
          検索
        </button>
        {error && (
          <p
            id="search-error"
            role="alert"
            className="absolute top-full left-0 z-10 mt-1 rounded bg-white px-2 py-1 text-sm text-red-700 shadow"
          >
            {error}
          </p>
        )}
      </form>
    </search>
  );
}

/** 右上の自分の名前。押すとプロフィール設定を開く */
function ProfileButton() {
  const user = useUser();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`${user.displayName}(プロフィールを変える)`}
        title="押すと、アバター、表示名、ステータスを変えられます"
        className="flex min-w-0 items-center gap-2 rounded px-1 py-1 text-sm hover:bg-slate-100 sm:px-2"
      >
        <Avatar user={user} size="sm" />
        {/* スマホの幅では、アバターだけにする */}
        <span className="hidden truncate sm:inline">{user.displayName}</span>
        <StatusEmoji user={user} />
      </button>
      {open && <ProfileModal onClose={() => setOpen(false)} />}
    </>
  );
}
