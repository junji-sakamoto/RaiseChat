import { type ArgumentsHost, Catch, type ExceptionFilter } from "@nestjs/common";
import type { Request, Response } from "express";
import { ApiError } from "./api-error.js";
import type { ApiErrorBody } from "./api-types.js";

/** NestJSやExpressが投げたエラーの番号(404、413など)を取り出す */
function statusOf(error: unknown): number | null {
  if (!(error instanceof Error) || !("status" in error)) return null;
  return typeof error.status === "number" ? error.status : null;
}

function toApiError(error: unknown): ApiError | null {
  if (error instanceof ApiError) return error;
  const status = statusOf(error);
  switch (status) {
    case 400:
      return new ApiError(
        400,
        "INVALID_INPUT",
        "送信されたデータの形式が正しくありません",
      );
    case 404:
      return new ApiError(404, "NOT_FOUND", "見つかりません");
    case 413:
      return new ApiError(413, "TOO_LARGE", "送信されたデータが大きすぎます");
  }
  if (status !== null && status >= 400 && status < 500) {
    return new ApiError(status, "BAD_REQUEST", "この操作は受け付けられません");
  }
  return null;
}

/** すべてのエラーを { error: { code, message } } の形で返す */
@Catch()
export class ApiErrorFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const response = http.getResponse<Response>();
    let error = toApiError(exception);
    if (!error) {
      // 内部の詳細は利用者に見せず、サーバーのログだけに残す
      console.error(
        `${http.getRequest<Request>().method} でエラーが発生しました`,
        exception,
      );
      error = new ApiError(
        500,
        "INTERNAL_ERROR",
        "エラーが発生しました。時間をおいて試してください",
      );
    }
    if (response.headersSent) {
      response.end();
      return;
    }
    const body: ApiErrorBody = {
      error: {
        code: error.code,
        message: error.message,
        fields: error.options.fields,
      },
    };
    response
      .status(error.status)
      .set(error.options.headers ?? {})
      .json(body);
  }
}
