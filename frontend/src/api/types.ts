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
