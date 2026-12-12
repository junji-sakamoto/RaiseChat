/**
 * サーバーからブラウザへ届くイベントの一覧(docs/05-api.md)。
 * ワークスペースとチャンネルを作るフェーズ3から追加する。
 */
export type ServerToClientEvents = Record<never, never>;

/** 書き込みはHTTPのAPIで受けるため、ブラウザから送るイベントはない */
export type ClientToServerEvents = Record<never, never>;
