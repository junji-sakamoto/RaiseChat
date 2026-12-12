import { SESSION_SECONDS } from "./session.service.js";

const SESSION_COOKIE = "raisechat_session";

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

function cookie(value: string, maxAge: number): string {
  // HttpOnly: JavaScriptから読めない / Secure: HTTPSだけで送る(本番のみ)
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure}`;
}

export const sessionCookie = (token: string) => cookie(token, SESSION_SECONDS);
export const clearedSessionCookie = () => cookie("", 0);
