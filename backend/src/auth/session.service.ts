import { createHash, randomBytes } from "node:crypto";
import { Injectable } from "@nestjs/common";
import type { Me } from "../common/api-types.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { RedisService } from "../redis/redis.service.js";

const SESSION_DAYS = 30;
export const SESSION_SECONDS = SESSION_DAYS * 24 * 60 * 60;

// ログイン確認の結果をRedisに覚えておく時間
const CACHE_MS = 60 * 1000;
// ログアウトの印。覚えておく時間より長く残す
const REVOKED = "revoked";
const REVOKED_MS = 2 * CACHE_MS;

export type Session = { id: string; user: Me };

// 元の文字列が十分に長くランダムなので、速いSHA-256で足りる
function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

// Cookieの文字列そのものは、Redisにも入れない
const cacheKey = (tokenHash: string) => `session:${tokenHash}`;

@Injectable()
export class SessionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  /** ログイン状態を作り、Cookieに入れる文字列を返す。DBにはハッシュだけを保存する */
  async create(userId: string): Promise<string> {
    const token = randomBytes(32).toString("base64url");
    await this.prisma.session.deleteMany({
      where: { userId, expiresAt: { lte: new Date() } },
    });
    await this.prisma.session.create({
      data: {
        userId,
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + SESSION_SECONDS * 1000),
      },
    });
    return token;
  }

  /** ログイン状態を確かめる。全APIで使うため、結果を短い間Redisに覚えておく */
  async find(token: string | null): Promise<Session | null> {
    if (!token) return null;
    const tokenHash = hashToken(token);
    const key = cacheKey(tokenHash);
    const cached = await this.redis.attempt((redis) => redis.get(key));
    if (cached === REVOKED) return null;
    if (cached) return JSON.parse(cached) as Session;

    const found = await this.prisma.session.findFirst({
      where: { tokenHash, expiresAt: { gt: new Date() } },
      select: {
        id: true,
        expiresAt: true,
        user: {
          select: {
            id: true,
            loginId: true,
            displayName: true,
            statusEmoji: true,
            statusText: true,
          },
        },
      },
    });
    if (!found) return null;

    const { expiresAt, ...session } = found;
    // ログインの期限を過ぎてまで覚えておかない
    const cacheMs = Math.min(CACHE_MS, expiresAt.getTime() - Date.now());
    if (cacheMs > 0) {
      // NXは「まだないときだけ書く」。確認の途中でログアウトされても、その印を上書きしない
      await this.redis.attempt((redis) =>
        redis.set(key, JSON.stringify(session), "PX", cacheMs, "NX"),
      );
    }
    return session;
  }

  /** ログイン状態を消す。先にデータベースから消し、覚えていた分を無効の印で上書きする */
  async delete(token: string): Promise<void> {
    const tokenHash = hashToken(token);
    await this.prisma.session.deleteMany({ where: { tokenHash } });
    await this.redis.attempt((redis) =>
      redis.set(cacheKey(tokenHash), REVOKED, "PX", REVOKED_MS),
    );
  }
}
