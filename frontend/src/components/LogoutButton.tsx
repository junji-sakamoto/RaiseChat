import { useState } from "react";
import { authApi } from "../api/auth";
import { announceSessionChange } from "../auth/session-sync";

export function LogoutButton() {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function handleClick() {
    setPending(true);
    setFailed(false);
    try {
      await authApi.logout();
      // 開いている他のタブも、ログイン画面へ移らせる
      announceSessionChange();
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
        className="rounded border border-slate-300 px-2 py-1 text-sm whitespace-nowrap hover:bg-slate-100 disabled:opacity-60 sm:px-4 sm:py-2 sm:text-base"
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
