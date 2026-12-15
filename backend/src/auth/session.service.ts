import { createHash, randomBytes } from "node:crypto";
import { Injectable } from "@nestjs/common";
import type { Me } from "../common/api-types.js";
import { toUserSummary, userColumns } from "../common/user-summary.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { RedisService } from "../redis/redis.service.js";

const SESSION_DAYS = 30;
export const SESSION_SECONDS = SESSION_DAYS * 24 * 60 * 60;

// ログイン確認の結果をRedisに覚えておく時間
const CACHE_MS = 60 * 1000;
// ログアウトの印。覚えておく時間より長く残す
const REVOKED = "revoked";
const REVOKED_MS = 2 * CACHE_MS;

/** expiresAt はログインの期限(ミリ秒) */
export type Session = { id: string; user: Me; expiresAt: number };

// 元の文字列が十分に長くランダムなので、速いSHA-256で足りる
function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

// Cookieの文字列そのものは、Redisにも入れない。
// Sessionの形を変えたら番号も変え、前の形で覚えた分を読まないようにする
const cacheKey = (tokenHash: string) => `session3:${tokenHash}`;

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
        user: { select: userColumns },
      },
    });
    if (!found) return null;

    const session: Session = {
      id: found.id,
      user: toUserSummary(found.user),
      expiresAt: found.expiresAt.getTime(),
    };
    // ログインの期限を過ぎてまで覚えておかない
    const cacheMs = Math.min(CACHE_MS, session.expiresAt - Date.now());
    if (cacheMs > 0) {
      // NXは「まだないときだけ書く」。確認の途中でログアウトされても、その印を上書きしない
      await this.redis.attempt((redis) =>
        redis.set(key, JSON.stringify(session), "PX", cacheMs, "NX"),
      );
    }
    return session;
  }

  /** 今もログイン中かを、覚えている結果を使わずデータベースで確かめる */
  async isActive(id: string): Promise<boolean> {
    const count = await this.prisma.session.count({
      where: { id, expiresAt: { gt: new Date() } },
    });
    return count > 0;
  }

  /**
   * この人について覚えているログイン確認の結果を消す。プロフィールを変えた後に呼ぶ。
   * Redisが使えないときは消せないが、覚えておく時間(1分)が過ぎれば新しい内容になる
   */
  async forgetUser(userId: string): Promise<void> {
    const sessions = await this.prisma.session.findMany({
      where: { userId },
      select: { tokenHash: true },
    });
    if (sessions.length === 0) return;
    await this.redis.attempt((redis) =>
      redis.del(...sessions.map(({ tokenHash }) => cacheKey(tokenHash))),
    );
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
