import { Link } from "react-router";

export function NotFoundPage() {
  return (
    <main className="px-6 py-16 text-center">
      <title>ページが見つかりません | RaiseChat</title>
      <h1 className="text-2xl font-bold">ページが見つかりません</h1>
      <Link to="/" className="mt-4 inline-block text-blue-700 underline">
        最初の画面へ
      </Link>
    </main>
  );
}
