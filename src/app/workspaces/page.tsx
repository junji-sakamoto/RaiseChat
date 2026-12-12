import type { Metadata } from "next";
import { LogoutButton } from "@/components/logout-button";
import { requireUser } from "@/server/auth/current-user";

export const metadata: Metadata = { title: "ワークスペース | RaiseChat" };

export default async function WorkspacesPage() {
  const user = await requireUser();
  return (
    <main className="mx-auto max-w-2xl px-6 py-16">
      <h1 className="text-2xl font-bold">ワークスペース</h1>
      <p className="mt-4">
        {user.displayName}(@{user.loginId})としてログインしています。
      </p>
      <p className="mt-2 text-slate-600">
        ワークスペースの機能は、次のフェーズで追加します。
      </p>
      <div className="mt-8">
        <LogoutButton />
      </div>
    </main>
  );
}
