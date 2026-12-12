/** 動作確認用。フェーズ2の公開前に、/dev/realtime と一緒に削除する。 */
export type DevPing = {
  id: string;
  text: string;
  sentAt: string;
};

/** サーバーからブラウザへ届くイベントの一覧 */
export interface ServerToClientEvents {
  "dev:ping": (ping: DevPing) => void;
}

/** 書き込みはHTTPのAPIで受けるため、ブラウザから送るイベントはない */
export type ClientToServerEvents = Record<never, never>;
