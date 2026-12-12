import { requireSession } from "@/server/auth/session";
import { apiHandler } from "@/server/http";

/** ログイン中の本人の情報 */
export const GET = apiHandler(async (request) => {
  const { user } = await requireSession(request);
  return Response.json(user, { headers: { "Cache-Control": "no-store" } });
});
