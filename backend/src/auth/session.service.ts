import { createHash, randomBytes } from "node:crypto";
import { Injectable } from "@nestjs/common";
import type { Me } from "../common/api-types.js";
import { PrismaService } from "../prisma/prisma.service.js";

const SESSION_DAYS = 30;
export const SESSION_SECONDS = SESSION_DAYS * 24 * 60 * 60;

export type Session = { id: string; user: Me };

// 元の文字列が十分に長くランダムなので、速いSHA-256で足りる
function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

@Injectable()
export class SessionService {
  constructor(private readonly prisma: PrismaService) {}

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

  async find(token: string | null): Promise<Session | null> {
    if (!token) return null;
    return this.prisma.session.findFirst({
      where: { tokenHash: hashToken(token), expiresAt: { gt: new Date() } },
      select: {
        id: true,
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
  }

  async delete(id: string): Promise<void> {
    await this.prisma.session.deleteMany({ where: { id } });
  }
}
