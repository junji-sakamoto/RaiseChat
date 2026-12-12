import { ApiError } from "../common/api-error.js";

const MAX_KEYS = 10_000;

type Entry = { count: number; resetAt: number };

export function tooManyAttempts(waitMs: number): ApiError {
  const seconds = Math.ceil(waitMs / 1000);
  return new ApiError(
    429,
    "TOO_MANY_ATTEMPTS",
    `試行回数が多すぎます。約${Math.ceil(seconds / 60)}分後に試してください`,
    { headers: { "Retry-After": String(seconds) } },
  );
}

/**
 * 一定時間内の回数を、このサーバーのメモリで制限する。再起動すると数え直しになる。
 * ふだんはRedisで数え(rate-limit.service.ts)、Redisを使えないときだけ使う。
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
      throw tooManyAttempts(entry.resetAt - now);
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
