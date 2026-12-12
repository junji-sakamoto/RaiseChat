"use client";

import { useState } from "react";

export function LogoutButton() {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function handleClick() {
    setPending(true);
    setFailed(false);
    const response = await fetch("/api/auth/logout", { method: "POST" }).catch(
      () => null,
    );
    if (response?.ok) {
      // ページごと読み込み直し、前の利用者の表示やデータを残さない
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/login");
      return;
    }
    setFailed(true);
    setPending(false);
  }

  return (
    <div>
      <button
        type="button"
        onClick={handleClick}
        disabled={pending}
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
