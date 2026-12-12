import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
} from "@nestjs/common";
import type { Request } from "express";
import { ApiError } from "./api-error.js";
import { isSameOrigin } from "./origin.js";

/** すべてのAPIで、書き込みの送信元のサイトを確認する */
@Injectable()
export class OriginGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { method, headers } = context.switchToHttp().getRequest<Request>();
    if (
      !["GET", "HEAD"].includes(method) &&
      !isSameOrigin(headers.origin, headers.host)
    ) {
      throw new ApiError(403, "INVALID_ORIGIN", "この操作は受け付けられません");
    }
    return true;
  }
}
