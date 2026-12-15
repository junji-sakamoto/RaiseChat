/**
 * 画面の表示中に予期しないエラーが起きたときの表示。真っ白にせず、戻り方を案内する。
 * 内部の詳細は画面に出さない(開発中はブラウザの開発者ツールに出る)
 */
export function RouteError() {
  return (
    <main className="mx-auto max-w-md px-6 py-16 text-center">
      <title>エラー | RaiseChat</title>
      <h1 className="text-xl font-bold">問題が発生しました</h1>
      <p role="alert" className="mt-4 text-slate-600">
        画面の表示中に、予期しないエラーが起きました。再読み込みすると直ることがあります。
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="rounded bg-slate-900 px-4 py-2 font-medium text-white hover:bg-slate-700"
        >
          再読み込み
        </button>
        {/* 壊れた画面の部品を使わず、ページごと移動する */}
        <a
          href="/workspaces"
          className="rounded border border-slate-300 px-4 py-2 hover:bg-slate-100"
        >
          ワークスペースの一覧へ
        </a>
      </div>
    </main>
  );
}
