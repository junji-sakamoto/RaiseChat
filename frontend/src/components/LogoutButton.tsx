import { useState } from "react";
import { authApi } from "../api/auth";

export function LogoutButton() {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function handleClick() {
    setPending(true);
    setFailed(false);
    try {
      await authApi.logout();
      // ページごと読み込み直し、前の利用者の表示やデータを残さない
      window.location.assign("/login");
    } catch {
      setFailed(true);
      setPending(false);
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={handleClick}
        disabled={pending}
        title="ログアウトして、ログイン画面に戻ります"
        className="rounded border border-slate-300 px-4 py-2 hover:bg-slate-100 disabled:opacity-60"
      >
        ログアウト
      </button>
      {failed && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          ログアウトできませんでした。もう一度試してください
        </p>
      )}
    </div>
  );
}
