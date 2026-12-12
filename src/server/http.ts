import type { z } from "zod";
import type { ApiErrorBody } from "@/lib/api-types";
import { isSameOrigin } from "@/server/origin";

const MAX_JSON_BYTES = 64 * 1024;

/** 利用者に見せてよいエラー。投げると、決まった形の返事になる */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly options: {
      fields?: Record<string, string>;
      headers?: Record<string, string>;
    } = {},
  ) {
    super(message);
  }
}

function errorResponse(error: ApiError): Response {
  const body: ApiErrorBody = {
    error: {
      code: error.code,
      message: error.message,
      fields: error.options.fields,
    },
  };
  return Response.json(body, {
    status: error.status,
    headers: error.options.headers,
  });
}

/** すべてのAPIを包む。送信元の確認と、エラーの返し方を共通にする */
export function apiHandler<Context = unknown>(
  handler: (request: Request, context: Context) => Promise<Response>,
) {
  return async (request: Request, context: Context): Promise<Response> => {
    try {
      if (
        !["GET", "HEAD"].includes(request.method) &&
        !isSameOrigin(request.headers.get("origin"), request.headers.get("host"))
      ) {
        throw new ApiError(403, "INVALID_ORIGIN", "この操作は受け付けられません");
      }
      return await handler(request, context);
    } catch (error) {
      if (error instanceof ApiError) return errorResponse(error);
      // 内部の詳細は利用者に見せず、サーバーのログだけに残す
      console.error(`${request.method} でエラーが発生しました`, error);
      return errorResponse(
        new ApiError(
          500,
          "INTERNAL_ERROR",
          "エラーが発生しました。時間をおいて試してください",
        ),
      );
    }
  };
}

async function readText(request: Request): Promise<string> {
  const reader = request.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_JSON_BYTES) {
      await reader.cancel();
      throw new ApiError(413, "TOO_LARGE", "送信されたデータが大きすぎます");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** JSONを読み取り、入力ルールに合うかを確かめる */
export async function readJson<Schema extends z.ZodType>(
  request: Request,
  schema: Schema,
): Promise<z.output<Schema>> {
  const text = await readText(request);
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new ApiError(400, "INVALID_INPUT", "送信されたデータの形式が正しくありません");
  }

  const result = schema.safeParse(json);
  if (result.success) return result.data;

  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) {
    fields[issue.path.join(".")] ??= issue.message;
  }
  throw new ApiError(400, "INVALID_INPUT", "入力内容を確認してください", {
    fields,
  });
}

/**
 * 接続元のIPアドレス。試行回数の制限だけに使う。
 * 公開先のRenderはCloudflareを経由し、cf-connecting-ip に利用者のIPが入る。
 */
export function getClientIp(request: Request): string {
  return (
    request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0].trim() ??
    "unknown"
  );
}
