import {
  clearedSessionCookie,
  deleteSession,
  findSession,
  readSessionToken,
} from "@/server/auth/session";
import { apiHandler } from "@/server/http";
import { disconnectSession } from "@/server/realtime/io";

/** ログアウト。期限切れなどですでにログインしていなくても、Cookieを消して成功にする */
export const POST = apiHandler(async (request) => {
  const session = await findSession(
    readSessionToken(request.headers.get("cookie")),
  );
  if (session) {
    await deleteSession(session.id);
    disconnectSession(session.id);
  }
  return new Response(null, {
    status: 204,
    headers: { "Set-Cookie": clearedSessionCookie() },
  });
});
