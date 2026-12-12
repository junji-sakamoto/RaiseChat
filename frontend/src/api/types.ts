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
