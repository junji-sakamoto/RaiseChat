import { Injectable } from "@nestjs/common";
import { RedisService } from "../redis/redis.service.js";
import { RateLimiter, tooManyAttempts } from "./rate-limit.js";

// Luaで書いた処理は、途中に他の処理が割り込まない。同時に送られても上限を超えない。
// 通すときは0、断るときは残りのミリ秒を返す
const CONSUME = `
local count = tonumber(redis.call("GET", KEYS[1]) or "0")
if count >= tonumber(ARGV[1]) then
  return math.max(redis.call("PTTL", KEYS[1]), 1)
end
if redis.call("INCR", KEYS[1]) == 1 then
  redis.call("PEXPIRE", KEYS[1], ARGV[2])
end
return 0`;

const REFUND = `
if tonumber(redis.call("GET", KEYS[1]) or "0") > 0 then
  redis.call("DECR", KEYS[1])
end
return 0`;

/** 回数をRedisで数え、サーバーの間で共有する。Redisを使えないときは、このサーバーのメモリで数える */
export class SharedRateLimiter {
  private readonly memory: RateLimiter;

  constructor(
    private readonly redis: RedisService,
    private readonly name: string,
    private readonly limit: number,
    private readonly windowMs: number,
  ) {
    this.memory = new RateLimiter(limit, windowMs);
  }

  /** 処理の前に1回分を数える。上限を超えていたら断る */
  async consume(key: string): Promise<void> {
    const waitMs = await this.redis.attempt((redis) =>
      redis.eval(CONSUME, 1, this.redisKey(key), this.limit, this.windowMs),
    );
    if (waitMs === undefined) this.memory.consume(key);
    else if (Number(waitMs) > 0) throw tooManyAttempts(Number(waitMs));
  }

  /** 成功した分は数えない */
  async refund(key: string): Promise<void> {
    this.memory.refund(key);
    await this.redis.attempt((redis) =>
      redis.eval(REFUND, 1, this.redisKey(key)),
    );
  }

  async reset(key: string): Promise<void> {
    this.memory.reset(key);
    await this.redis.attempt((redis) => redis.del(this.redisKey(key)));
  }

  private redisKey(key: string): string {
    return `rate:${this.name}:${key}`;
  }
}

const MINUTE = 60 * 1000;

@Injectable()
export class RateLimitService {
  /** 同じIDと接続元の組み合わせでの、ログインの失敗 */
  readonly loginByIdAndIp: SharedRateLimiter;
  /** 接続元を変えながら、同じIDを狙う場合 */
  readonly loginById: SharedRateLimiter;
  /** 同じ接続元からの新規登録。学校など、複数人が同じ接続元になる場合も考えた回数 */
  readonly registerByIp: SharedRateLimiter;

  constructor(redis: RedisService) {
    this.loginByIdAndIp = new SharedRateLimiter(
      redis,
      "login-id-ip",
      5,
      15 * MINUTE,
    );
    this.loginById = new SharedRateLimiter(redis, "login-id", 20, 15 * MINUTE);
    this.registerByIp = new SharedRateLimiter(
      redis,
      "register-ip",
      30,
      60 * MINUTE,
    );
  }
}
