import type { Request } from "express";

/**
 * 接続元のIPアドレス。試行回数の制限だけに使う。
 * 公開先のRenderはCloudflareを経由し、cf-connecting-ip に利用者のIPが入る。
 */
export function getClientIp(request: Request): string {
  return (
    request.get("cf-connecting-ip") ??
    request.get("x-forwarded-for")?.split(",")[0].trim() ??
    "unknown"
  );
}
