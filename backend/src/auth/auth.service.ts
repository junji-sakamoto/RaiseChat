import { Injectable } from "@nestjs/common";
import { ApiError } from "../common/api-error.js";
import { PrismaService } from "../prisma/prisma.service.js";
import type { LoginInput, RegisterInput } from "./auth-schema.js";
import { hashPassword, verifyPassword } from "./password.js";
import { RateLimitService } from "./rate-limit.service.js";

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "P2002";
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly limits: RateLimitService,
  ) {}

  /** 新規登録。作ったユーザーのIDを返す */
  async register(
    { loginId, password }: RegisterInput,
    ip: string,
  ): Promise<string> {
    await this.limits.registerByIp.consume(ip);
    const passwordHash = await hashPassword(password);
    try {
      const user = await this.prisma.user.create({
        data: { loginId, passwordHash, displayName: loginId },
      });
      return user.id;
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const message = "このユーザーIDは使われています";
      throw new ApiError(409, "LOGIN_ID_TAKEN", message, {
        fields: { loginId: message },
      });
    }
  }

  /** IDとパスワードを確かめ、ユーザーのIDを返す */
  async verify({ loginId, password }: LoginInput, ip: string): Promise<string> {
    const idAndIp = `${loginId} ${ip}`;
    await this.limits.loginByIdAndIp.consume(idAndIp);
    await this.limits.loginById.consume(loginId);

    const user = await this.prisma.user.findUnique({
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

    await this.limits.loginByIdAndIp.reset(idAndIp);
    await this.limits.loginById.refund(loginId);
    return user.id;
  }
}
