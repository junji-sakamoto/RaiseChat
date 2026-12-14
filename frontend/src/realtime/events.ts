// backend/src/realtime/events.ts にも同じ型がある。変えたら両方を直す

/** サーバーからブラウザへ届くイベントの一覧(docs/05-api.md) */
export type ServerToClientEvents = {
  /** 部屋に入り終わった。これより前の配信は届いていないことがある */
  ready: () => void;
  "workspace:joined": (data: { workspaceId: string }) => void;
  "workspace:removed": (data: { workspaceId: string }) => void;
  "workspace:members-changed": (data: { workspaceId: string }) => void;
};

/** 書き込みはHTTPのAPIで行うため、ブラウザから送るイベントはない */
export type ClientToServerEvents = Record<never, never>;
