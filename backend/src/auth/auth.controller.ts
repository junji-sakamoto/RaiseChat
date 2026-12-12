import { Body, Controller, HttpCode, Post, Req, Res } from "@nestjs/common";
import type { Request, Response } from "express";
import { getClientIp } from "../common/client-ip.js";
import { ZodPipe } from "../common/zod.pipe.js";
import { RealtimeGateway } from "../realtime/realtime.gateway.js";
import {
  type LoginInput,
  loginSchema,
  type RegisterInput,
  registerSchema,
} from "./auth-schema.js";
import { AuthService } from "./auth.service.js";
import { Public } from "./public.decorator.js";
import {
  clearedSessionCookie,
  readSessionToken,
  sessionCookie,
} from "./session-cookie.js";
import { SessionService } from "./session.service.js";

@Public()
@Controller("auth")
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
    private readonly realtime: RealtimeGateway,
  ) {}

  /** 新規登録。成功すると、そのままログイン状態になる */
  @Post("register")
  async register(
    @Body(new ZodPipe(registerSchema)) input: RegisterInput,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ id: string }> {
    const id = await this.auth.register(input, getClientIp(request));
    response.set("Set-Cookie", sessionCookie(await this.sessions.create(id)));
    return { id };
  }

  @Post("login")
  @HttpCode(200)
  async login(
    @Body(new ZodPipe(loginSchema)) input: LoginInput,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ id: string }> {
    const id = await this.auth.verify(input, getClientIp(request));
    response.set("Set-Cookie", sessionCookie(await this.sessions.create(id)));
    return { id };
  }

  /** ログアウト。期限切れなどですでにログインしていなくても、Cookieを消して成功にする */
  @Post("logout")
  @HttpCode(204)
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const token = readSessionToken(request.headers.cookie);
    const session = await this.sessions.find(token);
    if (token && session) {
      await this.sessions.delete(token);
      this.realtime.disconnectSession(session.id);
    }
    response.set("Set-Cookie", clearedSessionCookie());
  }
}
