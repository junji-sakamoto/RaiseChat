import { loginSchema } from "@/lib/auth-schema";
import { verifyPassword } from "@/server/auth/password";
import { loginById, loginByIdAndIp } from "@/server/auth/rate-limit";
import { createSession, sessionCookie } from "@/server/auth/session";
import { getDb } from "@/server/db";
import { ApiError, apiHandler, getClientIp, readJson } from "@/server/http";

export const POST = apiHandler(async (request) => {
  const { loginId, password } = await readJson(request, loginSchema);

  const idAndIp = `${loginId} ${getClientIp(request)}`;
  loginByIdAndIp.consume(idAndIp);
  loginById.consume(loginId);

  const user = await getDb().user.findUnique({
    where: { loginId },
    select: { id: true, passwordHash: true },
  });
  const valid = await verifyPassword(password, user?.passwordHash ?? null);
  if (!user || !valid) {
    // どちらが違うかは伝えない。IDが存在するかを推測されるのを防ぐ
    throw new ApiError(
      401,
      "INVALID_CREDENTIALS",
      "ユーザーIDまたはパスワードが違います",
    );
  }

  loginByIdAndIp.reset(idAndIp);
  loginById.refund(loginId);
  return Response.json(
    { id: user.id },
    { headers: { "Set-Cookie": sessionCookie(await createSession(user.id)) } },
  );
});
