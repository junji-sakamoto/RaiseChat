import type { Request } from "express";

/**
 * 接続元のIPアドレス。試行回数の制限だけに使う。
 * 公開先のRenderはCloudflareを経由し、cf-connecting-ip に利用者のIPが入る。
 * ヘッダーは送る側が偽装できるため、公開時のこの1つ以外は信用しない。
 */
export function getClientIp(request: Request): string {
  const fromCloudflare =
    process.env.NODE_ENV === "production"
      ? request.get("cf-connecting-ip")
      : undefined;
  return fromCloudflare ?? request.socket.remoteAddress ?? "unknown";
}
