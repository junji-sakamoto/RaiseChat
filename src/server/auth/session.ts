import { createHash, randomBytes } from "node:crypto";
import type { Me } from "@/lib/api-types";
import { getDb } from "@/server/db";
import { ApiError } from "@/server/http";

export const SESSION_COOKIE = "raisechat_session";
const SESSION_DAYS = 30;
const SESSION_SECONDS = SESSION_DAYS * 24 * 60 * 60;

export type CurrentSession = { id: string; user: Me };

// 元の文字列が十分に長くランダムなので、速いSHA-256で足りる
function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** ログイン状態を作り、Cookieに入れる文字列を返す。DBにはハッシュだけを保存する */
export async function createSession(userId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const db = getDb();
  await db.session.deleteMany({
    where: { userId, expiresAt: { lte: new Date() } },
  });
  await db.session.create({
    data: {
      userId,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + SESSION_SECONDS * 1000),
    },
  });
  return token;
}

export async function findSession(
  token: string | null | undefined,
): Promise<CurrentSession | null> {
  if (!token) return null;
  return getDb().session.findFirst({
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

export async function deleteSession(id: string): Promise<void> {
  await getDb().session.deleteMany({ where: { id } });
}

/** Cookieヘッダーからログイン用の文字列を取り出す。APIとSocket.IOで使う */
export function readSessionToken(
  cookieHeader: string | null | undefined,
): string | null {
  for (const part of cookieHeader?.split(";") ?? []) {
    const [name, value] = part.trim().split("=", 2);
    if (name === SESSION_COOKIE && value) return value;
  }
  return null;
}

/** APIで使う。ログインしていなければ401を返す */
export async function requireSession(request: Request): Promise<CurrentSession> {
  const session = await findSession(
    readSessionToken(request.headers.get("cookie")),
  );
  if (!session) {
    throw new ApiError(401, "UNAUTHORIZED", "ログインしてください");
  }
  return session;
}

function cookie(value: string, maxAge: number): string {
  // HttpOnly: JavaScriptから読めない / Secure: HTTPSだけで送る(本番のみ)
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure}`;
}

export const sessionCookie = (token: string) => cookie(token, SESSION_SECONDS);
export const clearedSessionCookie = () => cookie("", 0);
