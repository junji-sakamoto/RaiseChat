import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { getCurrentUser } from "@/server/auth/current-user";

/** ログイン前の画面。ログイン済みならワークスペース選択へ移動する */
export default async function AuthLayout({ children }: { children: ReactNode }) {
  if (await getCurrentUser()) redirect("/workspaces");
  return (
    <main className="flex min-h-dvh items-center justify-center bg-slate-100 px-4 py-12">
      <div className="w-full max-w-sm rounded-lg border border-slate-200 bg-white p-8">
        <p className="text-center text-2xl font-bold">RaiseChat</p>
        {children}
      </div>
    </main>
  );
}
