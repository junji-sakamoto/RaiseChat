import { registerSchema } from "@/lib/auth-schema";
import { hashPassword } from "@/server/auth/password";
import { registerByIp } from "@/server/auth/rate-limit";
import { createSession, sessionCookie } from "@/server/auth/session";
import { getDb } from "@/server/db";
import { ApiError, apiHandler, getClientIp, readJson } from "@/server/http";

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "P2002";
}

/** 新規登録。成功すると、そのままログイン状態になる */
export const POST = apiHandler(async (request) => {
  const { loginId, password } = await readJson(request, registerSchema);
  registerByIp.consume(getClientIp(request));

  const passwordHash = await hashPassword(password);
  const user = await getDb()
    .user.create({ data: { loginId, passwordHash, displayName: loginId } })
    .catch((error: unknown) => {
      if (!isUniqueViolation(error)) throw error;
      const message = "このユーザーIDは使われています";
      throw new ApiError(409, "LOGIN_ID_TAKEN", message, {
        fields: { loginId: message },
      });
    });

  return Response.json(
    { id: user.id },
    {
      status: 201,
      headers: { "Set-Cookie": sessionCookie(await createSession(user.id)) },
    },
  );
});
