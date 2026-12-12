import {
  Injectable,
  type OnApplicationShutdown,
  type OnModuleInit,
} from "@nestjs/common";
import { createAdapter } from "@socket.io/redis-adapter";
import { Redis } from "ioredis";
import { parseEnv } from "../common/env.js";

const STARTUP_WAIT_MS = 1000;
const LOG_INTERVAL_MS = 60_000;

export type RedisStatus = "ok" | "unavailable" | "off";

/**
 * Redisの操作。消えてもよいものだけを置く。
 * REDIS_URL がないときや止まっているときも、アプリは動き続ける。
 */
@Injectable()
export class RedisService implements OnModuleInit, OnApplicationShutdown {
  /** 命令と配信の送信用。つながっていなければ、待たずにすぐ失敗させる */
  private readonly client: Redis | null = null;
  /** 配信の受け取り用。受け取り専用の接続になるため、分ける必要がある */
  private readonly subscriber: Redis | null = null;
  private lastLoggedAt = 0;

  constructor() {
    const { REDIS_URL } = parseEnv(process.env);
    if (!REDIS_URL) return;

    const retryStrategy = (times: number) => Math.min(times * 200, 3000);
    this.client = new Redis(REDIS_URL, {
      retryStrategy,
      connectTimeout: 5000,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 0,
      commandTimeout: 500,
      // 返事が来なくなった接続は捨てて、つなぎ直す
      socketTimeout: 2000,
    });
    this.subscriber = new Redis(REDIS_URL, {
      retryStrategy,
      connectTimeout: 5000,
      maxRetriesPerRequest: null,
    });
    for (const redis of [this.client, this.subscriber]) {
      redis.on("error", (error) => this.logFailure(error));
    }
  }

  /** 起動直後から使えるように少しだけ待つ。つながらなくても起動は続ける */
  async onModuleInit(): Promise<void> {
    const { client } = this;
    if (!client || client.status === "ready") return;
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, STARTUP_WAIT_MS);
      client.once("ready", () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }

  /** Socket.IOを閉じた後に呼ばれる */
  onApplicationShutdown(): void {
    this.client?.disconnect();
    this.subscriber?.disconnect();
  }

  /** Redisを使う処理を試す。使えなければ undefined を返すので、呼ぶ側は別の方法で続ける */
  async attempt<T>(run: (redis: Redis) => Promise<T>): Promise<T | undefined> {
    if (!this.client) return undefined;
    try {
      return await run(this.client);
    } catch (error) {
      this.logFailure(error);
      return undefined;
    }
  }

  async status(): Promise<RedisStatus> {
    if (!this.client) return "off";
    const reply = await this.attempt((redis) => redis.ping());
    return reply === "PONG" ? "ok" : "unavailable";
  }

  /** 配信を複数のサーバーで共有するための部品。Redisを使わないときは null */
  createSocketAdapter(): ReturnType<typeof createAdapter> | null {
    if (!this.client || !this.subscriber) return null;
    // この部品は送信や購読の失敗を受け止めない。そのままだとアプリごと止まるため、ここで受け止める
    ignoreRejections(this.client, ["publish"]);
    ignoreRejections(this.subscriber, [
      "subscribe",
      "psubscribe",
      "unsubscribe",
      "punsubscribe",
    ]);
    return createAdapter(this.client, this.subscriber);
  }

  // 止まっている間に同じ記録が増え続けないよう、間隔を空ける。接続先や保存内容は出さない
  private logFailure(error: unknown): void {
    const now = Date.now();
    if (now - this.lastLoggedAt < LOG_INTERVAL_MS) return;
    this.lastLoggedAt = now;
    const reason =
      error instanceof Error
        ? "code" in error
          ? String(error.code)
          : error.name
        : "unknown";
    console.error(`Redisを使えないため、Redisなしで続けます(${reason})`);
  }
}

type AsyncMethod = (...args: unknown[]) => Promise<unknown>;

function ignoreRejections(redis: Redis, names: string[]): void {
  const methods = redis as unknown as Record<string, AsyncMethod>;
  for (const name of names) {
    const original = methods[name].bind(redis);
    methods[name] = (...args) => {
      const result = original(...args);
      result.catch(() => {});
      return result;
    };
  }
}
