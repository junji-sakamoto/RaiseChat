import { errorMessage } from "../api/client";

/** 取得中の灰色の仮表示と、取得できなかったときの表示 */
export function QueryPending({
  query,
}: {
  query: { error: unknown; refetch: () => unknown };
}) {
  if (query.error) {
    return (
      <div className="p-4 text-sm">
        <p role="alert" className="text-red-700">
          {errorMessage(query.error)}
        </p>
        <button
          type="button"
          onClick={() => void query.refetch()}
          className="mt-2 rounded border border-slate-300 bg-white px-3 py-1 text-slate-900 hover:bg-slate-100"
        >
          もう一度試す
        </button>
      </div>
    );
  }
  return (
    <output aria-label="読み込み中" className="block space-y-3 p-4">
      <span className="block h-4 w-3/4 animate-pulse rounded bg-slate-300" />
      <span className="block h-4 w-1/2 animate-pulse rounded bg-slate-300" />
    </output>
  );
}
