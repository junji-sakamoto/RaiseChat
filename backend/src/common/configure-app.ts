import type { NestExpressApplication } from "@nestjs/platform-express";
import type { NextFunction, Request, Response } from "express";

/** アプリの共通設定。本番と同じ形で確かめるため、main.ts とテストの両方で使う */
export function configureApp(app: NestExpressApplication): void {
  app.disable("x-powered-by");
  app.use((_request: Request, response: Response, next: NextFunction) => {
    response.set({
      // 別サイトの画面に埋め込み、誤って操作させる攻撃を防ぐ
      "X-Frame-Options": "DENY",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "same-origin",
    });
    next();
  });
  // 受け取るのはJSONだけ。アプリは bodyParser: false で作り、ここで上限を決める
  app.useBodyParser("json", { limit: "64kb" });
  app.setGlobalPrefix("api");
}
