import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Injectable,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import { ApiError } from "../common/api-error.js";
import type { Me } from "../common/api-types.js";
import { IS_PUBLIC } from "./public.decorator.js";
import { readSessionToken } from "./session-cookie.js";
import { type Session, SessionService } from "./session.service.js";

type AuthenticatedRequest = Request & { session: Session };

/** すべてのAPIでログインを確認する。@Public() を付けたAPIだけは通す */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const session = await this.sessions.find(
      readSessionToken(request.headers.cookie),
    );
    if (!session) throw new ApiError(401, "UNAUTHORIZED", "ログインしてください");
    request.session = session;
    return true;
  }
}

/** ログイン中の本人を受け取る。@Public() のAPIでは使えない */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): Me =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().session.user,
);
