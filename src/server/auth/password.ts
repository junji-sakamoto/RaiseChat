import { compare, hash } from "bcryptjs";

// 大きいほど解読されにくいが、処理も重くなる。
// 公開先の無料プランはCPUが小さいため、推奨範囲の下限の10にする
const COST = 10;

// 存在しないIDでも同じ時間をかけるための、どのパスワードとも一致しないハッシュ
let dummyHash: Promise<string> | undefined;

export function hashPassword(password: string): Promise<string> {
  return hash(password, COST);
}

/** ユーザーが存在しないときは null を渡す。処理時間の差からIDの有無を推測されるのを防ぐ */
export async function verifyPassword(
  password: string,
  passwordHash: string | null,
): Promise<boolean> {
  if (passwordHash !== null) return compare(password, passwordHash);
  dummyHash ??= hash(crypto.randomUUID(), COST);
  await compare(password, await dummyHash);
  return false;
}
