import { Navigate, Outlet } from "react-router";
import { useAuth } from "./auth-context";

/** 確認中と、確認できなかったときの表示 */
function AuthPending({ failed }: { failed: boolean }) {
  return (
    <main className="px-6 py-16 text-center text-slate-600">
      {failed ? (
        <>
          <p role="alert">
            通信できませんでした。接続を確認して、もう一度試してください
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 rounded border border-slate-300 px-4 py-2 hover:bg-slate-100"
          >
            再読み込み
          </button>
        </>
      ) : (
        <p>読み込み中…</p>
      )}
    </main>
  );
}

/** ログインが必要な画面。ログインしていなければログイン画面へ移動する */
export function RequireAuth() {
  const auth = useAuth();
  if (auth.status !== "ready") {
    return <AuthPending failed={auth.status === "error"} />;
  }
  return auth.user ? <Outlet /> : <Navigate to="/login" replace />;
}

/** ログイン前の画面。ログイン済みならワークスペース選択へ移動する */
export function GuestOnly() {
  const auth = useAuth();
  if (auth.status !== "ready") {
    return <AuthPending failed={auth.status === "error"} />;
  }
  if (auth.user) return <Navigate to="/workspaces" replace />;
  return (
    <main className="flex min-h-dvh items-center justify-center bg-slate-100 px-4 py-12">
      <div className="w-full max-w-sm rounded-lg border border-slate-200 bg-white p-8">
        <p className="text-center text-2xl font-bold">RaiseChat</p>
        <Outlet />
      </div>
    </main>
  );
}
