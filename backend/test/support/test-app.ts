import type { AddressInfo } from "node:net";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { AppModule } from "../../src/app.module.js";
import { SessionService } from "../../src/auth/session.service.js";
import { configureApp } from "../../src/common/configure-app.js";
import { PrismaService } from "../../src/prisma/prisma.service.js";
import { RedisService } from "../../src/redis/redis.service.js";

/** 本番と同じ組み立てでアプリを起動する。ポートは空いている番号を使う */
export async function startTestApp() {
  const module = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = module.createNestApplication<NestExpressApplication>({
    bodyParser: false,
  });
  configureApp(app);
  await app.listen(0, "127.0.0.1");
  const { port } = app.getHttpServer().address() as AddressInfo;
  const url = `http://127.0.0.1:${port}`;
  const db = app.get(PrismaService);
  const redis = app.get(RedisService);

  return {
    app,
    db,
    redis,
    url,
    async reset() {
      await db.workspace.deleteMany();
      await db.user.deleteMany();
      await redis.attempt((client) => client.flushdb());
    },
    get(path: string, cookie?: string) {
      const test = request(url).get(path);
      return cookie ? test.set("Cookie", cookie) : test;
    },
    post(
      path: string,
      options: { body?: unknown; cookie?: string; origin?: string | null } = {},
    ) {
      const { body, cookie, origin = url } = options;
      const test = request(url).post(path);
      if (origin) test.set("Origin", origin);
      if (cookie) test.set("Cookie", cookie);
      return body === undefined ? test : test.send(body as object);
    },
    patch(path: string, options: { body: unknown; cookie?: string }) {
      const test = request(url).patch(path).set("Origin", url);
      if (options.cookie) test.set("Cookie", options.cookie);
      return test.send(options.body as object);
    },
    put(path: string, cookie?: string) {
      const test = request(url).put(path).set("Origin", url);
      return cookie ? test.set("Cookie", cookie) : test;
    },
    delete(path: string, cookie?: string) {
      const test = request(url).delete(path).set("Origin", url);
      return cookie ? test.set("Cookie", cookie) : test;
    },
  };
}

export type TestApp = Awaited<ReturnType<typeof startTestApp>>;

/** 画面を通さずにログイン状態を作る */
export async function login(t: TestApp, loginId = "tanaka") {
  const user = await t.db.user.upsert({
    where: { loginId },
    update: {},
    create: { loginId, displayName: loginId, passwordHash: "-" },
  });
  const token = await t.app.get(SessionService).create(user.id);
  return { userId: user.id, token, cookie: `raisechat_session=${token}` };
}

/** Set-Cookieの行を取り出す */
export function setCookie(response: request.Response): string {
  return response.get("Set-Cookie")?.[0] ?? "";
}

/** Set-Cookieから、次の送信に付ける「名前=値」を取り出す */
export function cookieFrom(response: request.Response): string {
  return setCookie(response).split(";")[0];
}
