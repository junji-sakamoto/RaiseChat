import type { ApiErrorBody } from "./types";

/** APIが断ったときのエラー */
export class ApiError extends Error {
  readonly status: number;
  readonly fields?: Record<string, string>;

  constructor(status: number, message: string, fields?: Record<string, string>) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

/**
 * APIとの通信はすべてここを通す。ログインのCookieはブラウザが自動で送る。
 * 断られたら ApiError、サーバーに届かなければ別のエラーを投げる。
 */
export async function request<T>(
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  const { method = "GET", body } = options;
  const response = await fetch(path, {
    method,
    headers:
      body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    const { error } = (await response.json()) as ApiErrorBody;
    throw new ApiError(response.status, error.message, error.fields);
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
}
