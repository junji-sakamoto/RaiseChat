import type { UserSummary } from "./api-types.js";

/** UserSummary を作るために、データベースから読む列 */
export const userColumns = {
  id: true,
  loginId: true,
  displayName: true,
  avatarKey: true,
  statusEmoji: true,
  statusText: true,
} as const;

type UserRow = {
  id: string;
  loginId: string;
  displayName: string;
  avatarKey: string | null;
  statusEmoji: string | null;
  statusText: string | null;
};

/**
 * アバターを開くURL。保存場所の名前の最後(ランダムなID)を付け、
 * 画像を変えるとURLも変わるようにする。ブラウザに古い画像が残らない
 */
export const avatarUrl = (userId: string, avatarKey: string | null) =>
  avatarKey
    ? `/api/users/${userId}/avatar?v=${avatarKey.split("/").at(-1)}`
    : null;

/** 画面に渡す形にする。保存場所の名前そのものは返さない */
export const toUserSummary = ({
  avatarKey,
  ...user
}: UserRow): UserSummary => ({
  ...user,
  avatarUrl: avatarUrl(user.id, avatarKey),
});
