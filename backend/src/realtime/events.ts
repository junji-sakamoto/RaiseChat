// frontend/src/realtime/events.ts にも同じ型がある。変えたら両方を直す

import type { Message, UserSummary } from "../common/api-types.js";

type ChannelRef = { workspaceId: string; channelId: string };
type MessageEvent = { workspaceId: string; message: Message };

/** サーバーからブラウザへ届くイベントの一覧(docs/05-api.md) */
export type ServerToClientEvents = {
  /** 部屋に入り終わった。これより前の配信は届いていないことがある */
  ready: () => void;
  "workspace:joined": (data: { workspaceId: string }) => void;
  "workspace:removed": (data: { workspaceId: string }) => void;
  "workspace:members-changed": (data: { workspaceId: string }) => void;
  /** パブリックチャンネルが作られた */
  "channel:created": (data: { workspaceId: string }) => void;
  /** 自分が参加した、招待された */
  "channel:joined": (data: { workspaceId: string }) => void;
  "channel:members-changed": (data: ChannelRef) => void;
  "channel:deleted": (data: ChannelRef) => void;
  /** 自分の未読の件数が変わった。メンションされた、取り消された、別の画面で読んだとき */
  "unread:changed": (data: { workspaceId: string }) => void;
  "message:created": (data: MessageEvent) => void;
  "message:updated": (data: MessageEvent) => void;
  "message:deleted": (data: MessageEvent) => void;
  /** プロフィールが変わった。本人と、同じワークスペースの人に届く */
  "user:updated": (data: { user: UserSummary }) => void;
};

/** 書き込みはHTTPのAPIで受けるため、ブラウザから送るイベントはない */
export type ClientToServerEvents = Record<never, never>;

/** サーバーどうしの連絡 */
export type InterServerEvents = {
  /** この人の入る部屋を、データベースを見て計算し直す */
  "rooms:sync": (userId: string) => void;
};
