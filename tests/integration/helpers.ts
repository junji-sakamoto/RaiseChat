import { loginById, loginByIdAndIp, registerByIp } from "@/server/auth/rate-limit";
import { getDb } from "@/server/db";

export const ORIGIN = "http://localhost:3000";

export async function resetAll() {
  await getDb().user.deleteMany();
  [loginById, loginByIdAndIp, registerByIp].forEach((l) => l.clear());
}

export function apiRequest(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    cookie?: string;
    origin?: string | null;
  } = {},
): Request {
  const { method = "POST", body, cookie, origin = ORIGIN } = options;
  const headers = new Headers({ host: "localhost:3000" });
  if (origin) headers.set("origin", origin);
  if (cookie) headers.set("cookie", cookie);
  return new Request(`${ORIGIN}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

/** Set-Cookieから、次の送信に付ける「名前=値」を取り出す */
export function cookieFrom(response: Response): string {
  return response.headers.get("set-cookie")?.split(";")[0] ?? "";
}
