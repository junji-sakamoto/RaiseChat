import type { NestExpressApplication } from "@nestjs/platform-express";
import type { NextFunction, Request, Response } from "express";

/**
 * 画面が読み込んでよいものの出どころ(Content-Security-Policy)。
 * 投稿の中身はスクリプトとして実行しない作りだが、万一の抜けがあっても、
 * このアプリ以外から読み込んだスクリプトや、送信先を止められるようにする。
 * @param storageOrigin 添付とアバターを期限つきURLで配る先(Supabase)。PC内に保存するときは null
 */
export function contentSecurityPolicy(storageOrigin: string | null): string {
  const files = storageOrigin ? ` ${storageOrigin}` : "";
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    `img-src 'self'${files}`,
    `media-src 'self'${files}`,
    // 'self' には、同じサイトへのSocket.IOの接続(wss://)も含まれる
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

/** 添付をSupabaseに置くときの、配る先のサイト */
function storageOrigin(): string | null {
  const { FILE_STORAGE, SUPABASE_URL } = process.env;
  return FILE_STORAGE === "supabase" && SUPABASE_URL && URL.canParse(SUPABASE_URL)
    ? new URL(SUPABASE_URL).origin
    : null;
}

/** アプリの共通設定。本番と同じ形で確かめるため、main.ts とテストの両方で使う */
export function configureApp(app: NestExpressApplication): void {
  app.disable("x-powered-by");
  const csp = contentSecurityPolicy(storageOrigin());
  app.use((_request: Request, response: Response, next: NextFunction) => {
    response.set({
      // 別サイトの画面に埋め込み、誤って操作させる攻撃を防ぐ
      "X-Frame-Options": "DENY",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "same-origin",
      "Content-Security-Policy": csp,
    });
    next();
  });
  // 受け取るのはJSONだけ。アプリは bodyParser: false で作り、ここで上限を決める
  app.useBodyParser("json", { limit: "64kb" });
  app.setGlobalPrefix("api");
}
