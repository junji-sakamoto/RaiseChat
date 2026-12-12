import { ApiError } from "../common/api-error.js";

const MAX_KEYS = 10_000;

type Entry = { count: number; resetAt: number };

/**
 * 一定時間内の回数を制限する。
 * サーバー1台で動かす前提でメモリに数える。再起動すると数え直しになる。
 */
export class RateLimiter {
  private readonly entries = new Map<string, Entry>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  /** 処理の前に1回分を数える。同時に大量に送っても、上限を超えた分は通さない */
  consume(key: string): void {
    const now = Date.now();
    let entry = this.entries.get(key);
    if (!entry || entry.resetAt <= now) {
      this.makeRoom(now);
      entry = { count: 0, resetAt: now + this.windowMs };
      this.entries.set(key, entry);
    }
    if (entry.count >= this.limit) {
      const seconds = Math.ceil((entry.resetAt - now) / 1000);
      throw new ApiError(
        429,
        "TOO_MANY_ATTEMPTS",
        `試行回数が多すぎます。約${Math.ceil(seconds / 60)}分後に試してください`,
        { headers: { "Retry-After": String(seconds) } },
      );
    }
    entry.count += 1;
  }

  /** 成功した分は数えない */
  refund(key: string): void {
    const entry = this.entries.get(key);
    if (entry && entry.count > 0) entry.count -= 1;
  }

  reset(key: string): void {
    this.entries.delete(key);
  }

  clear(): void {
    this.entries.clear();
  }

  // 記録が増え続けてメモリを使い切るのを防ぐ
  private makeRoom(now: number): void {
    if (this.entries.size < MAX_KEYS) return;
    for (const [key, entry] of this.entries) {
      if (entry.resetAt <= now) this.entries.delete(key);
    }
    for (const key of this.entries.keys()) {
      if (this.entries.size < MAX_KEYS) break;
      this.entries.delete(key);
    }
  }
}

const MINUTE = 60 * 1000;

/** 同じIDと接続元の組み合わせでの、ログインの失敗 */
export const loginByIdAndIp = new RateLimiter(5, 15 * MINUTE);
/** 接続元を変えながら、同じIDを狙う場合 */
export const loginById = new RateLimiter(20, 15 * MINUTE);
/** 同じ接続元からの新規登録。学校など、複数人が同じ接続元になる場合も考えた回数 */
export const registerByIp = new RateLimiter(30, 60 * MINUTE);
