// backend/src/common/api-types.ts にも同じ型がある。変えたら両方を直す

/** APIが返すエラーの形 */
export type ApiErrorBody = {
  error: {
    code: string;
    message: string;
    /** 入力欄ごとの理由。キーは項目名 */
    fields?: Record<string, string>;
  };
};

/** ログイン中の本人の情報。パスワードなどの秘密は含めない */
export type Me = {
  id: string;
  loginId: string;
  displayName: string;
  statusEmoji: string | null;
  statusText: string | null;
};

export type WorkspaceSummary = {
  id: string;
  name: string;
  /** 自分がオーナーか */
  isOwner: boolean;
};

export type WorkspaceMember = {
  id: string;
  loginId: string;
  displayName: string;
  statusEmoji: string | null;
  statusText: string | null;
  isOwner: boolean;
};

export type ChannelSummary = {
  id: string;
  /** DMでは空 */
  name: string | null;
  type: "PUBLIC" | "PRIVATE" | "DM";
  /** 自動で作られる general だけ true */
  isDefault: boolean;
  /** DMの相手。DM以外では空 */
  partner: DmPartner | null;
} & UnreadCounts;

/** 自分の未読。自分の投稿と、削除された投稿は数えない */
export type UnreadCounts = {
  /** 未読の投稿。スレッドの返信は数えない */
  unreadCount: number;
  /** 投稿の中の、自分あての未読のメンション */
  mentionCount: number;
  /** 返信の中に、自分あての未読のメンションがあるスレッド。先に呼ばれたものから並ぶ */
  threadMentions: { parentId: string; count: number }[];
};

export type DmPartner = {
  id: string;
  loginId: string;
  displayName: string;
  /** DMに参加しているか。キックされると false になり、送信できなくなる */
  isActive: boolean;
};

/** 「チャンネルを探す」に出す、パブリックチャンネル */
export type BrowseChannel = {
  id: string;
  name: string | null;
  /** 自分が参加しているか */
  joined: boolean;
};

export type ChannelMember = {
  id: string;
  loginId: string;
  displayName: string;
};

export type Message = {
  id: string;
  channelId: string;
  author: { id: string; loginId: string; displayName: string };
  /** 本文(Markdown)。削除されたときは空 */
  body: string;
  /** 日時は、2026-12-14T01:23:45.678Z の形の文字列 */
  createdAt: string;
  editedAt: string | null;
  isDeleted: boolean;
  /** スレッドの元のメッセージ。空なら通常の投稿 */
  parentId: string | null;
  /** 返信の件数。削除された返信は数えない */
  replyCount: number;
  /** 変更のたびに増える番号。大きいほうが新しい */
  revision: number;
  /** 絵文字ごとの、押した人。先に押された絵文字から並ぶ */
  reactions: Reaction[];
  /** 本文の @ユーザーID のうち、チャンネルの参加者だったもの */
  mentions: { id: string; loginId: string; displayName: string }[];
  /** 添付ファイル。アップロードした順に並ぶ。削除されたメッセージでは空 */
  attachments: Attachment[];
};

/** 添付ファイル。本体は /api/attachments/{id} で開く */
export type Attachment = {
  id: string;
  /** 元のファイル名 */
  fileName: string;
  /** 中身から判定した種類。image/png、video/mp4 など */
  mimeType: string;
  /** 大きさ(バイト) */
  size: number;
};

export type Reaction = {
  emoji: string;
  users: { id: string; displayName: string }[];
};

/** 会話の一部。新しい順に並ぶ */
export type MessagePage = {
  messages: Message[];
  /** さらに古いメッセージがあるか */
  hasMore: boolean;
};

/** スレッドの一部。messages は返信で、新しい順に並ぶ */
export type ThreadPage = MessagePage & { parent: Message };
