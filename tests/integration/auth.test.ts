import { createServer, type Server as HttpServer } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { POST as register } from "@/app/api/auth/register/route";
import { GET as me } from "@/app/api/me/route";
import { getDb } from "@/server/db";
import { getIo, startRealtime } from "@/server/realtime/io";
import { apiRequest, cookieFrom, resetAll } from "./helpers";

const account = { loginId: "tanaka", password: "correct-password" };
const post = (
  handler: typeof login,
  path: string,
  options?: Parameters<typeof apiRequest>[1],
) => handler(apiRequest(path, options), {});
const signUp = () => post(register, "/api/auth/register", { body: account });
const signIn = (body: unknown = account) =>
  post(login, "/api/auth/login", { body });
const getMe = (cookie?: string) =>
  me(apiRequest("/api/me", { method: "GET", cookie, origin: null }), {});

let httpServer: HttpServer;
beforeAll(() => {
  httpServer = createServer();
  startRealtime(httpServer);
});
afterAll(async () => {
  await getIo().close();
  await getDb().$disconnect();
});
beforeEach(resetAll);

describe("新規登録", () => {
  it("登録すると、そのままログイン状態になる", async () => {
    const response = await signUp();
    expect(response.status).toBe(201);

    const current = await getMe(cookieFrom(response));
    expect(current.status).toBe(200);
    const body = await current.json();
    expect(body).toMatchObject({ loginId: "tanaka", displayName: "tanaka" });
    expect(body).not.toHaveProperty("passwordHash");
  });

  it("パスワードとCookieの値を、そのままDBに保存しない", async () => {
    const token = cookieFrom(await signUp()).split("=")[1];
    const user = await getDb().user.findFirstOrThrow({
      include: { sessions: true },
    });
    expect(token).not.toBe("");
    expect(JSON.stringify(user)).not.toContain(account.password);
    expect(JSON.stringify(user)).not.toContain(token);
  });

  it("CookieをJavaScriptから読めない設定にする", async () => {
    const cookie = (await signUp()).headers.get("set-cookie");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
  });

  it("使われているIDでは登録できない", async () => {
    await signUp();
    const response = await signUp();
    expect(response.status).toBe(409);
    expect((await response.json()).error.fields).toHaveProperty("loginId");
    expect(await getDb().user.count()).toBe(1);
  });

  it("ルールに合わない入力を、項目ごとの理由つきで断る", async () => {
    const response = await post(register, "/api/auth/register", {
      body: { loginId: "A", password: "short" },
    });
    expect(response.status).toBe(400);
    expect(Object.keys((await response.json()).error.fields).sort()).toEqual([
      "loginId",
      "password",
    ]);
  });
});

describe("ログイン", () => {
  beforeEach(async () => {
    await signUp();
  });

  it("正しいIDとパスワードでログインできる", async () => {
    const response = await signIn();
    expect(response.status).toBe(200);
    expect((await getMe(cookieFrom(response))).status).toBe(200);
  });

  it("IDとパスワードのどちらが違っても、同じ返事をする", async () => {
    const wrongPassword = await signIn({ ...account, password: "wrong" });
    const wrongId = await signIn({ ...account, loginId: "nobody" });
    expect(wrongPassword.status).toBe(401);
    expect(wrongId.status).toBe(401);
    expect(await wrongId.json()).toEqual(await wrongPassword.json());
  });

  it("5回失敗すると、正しいパスワードでも一時的に断る", async () => {
    const wrong = { ...account, password: "wrong" };
    const statuses = await Promise.all(
      Array.from({ length: 6 }, async () => (await signIn(wrong)).status),
    );
    expect(statuses.filter((s) => s === 401)).toHaveLength(5);
    expect(statuses.filter((s) => s === 429)).toHaveLength(1);

    const response = await signIn();
    expect(response.status).toBe(429);
    expect(Number(response.headers.get("retry-after"))).toBeGreaterThan(0);
  });

  it("別のサイトからの送信を断る", async () => {
    for (const origin of ["https://evil.example", null]) {
      const response = await post(login, "/api/auth/login", {
        body: account,
        origin,
      });
      expect(response.status).toBe(403);
    }
  });

  it("JSONでないデータと、大きすぎるデータを断る", async () => {
    const send = (body: string) =>
      login(
        new Request("http://localhost:3000/api/auth/login", {
          method: "POST",
          headers: { origin: "http://localhost:3000", host: "localhost:3000" },
          body,
        }),
        {},
      );
    expect((await send("{")).status).toBe(400);
    expect((await send("a".repeat(70_000))).status).toBe(413);
  });
});

describe("ログイン状態", () => {
  it("Cookieがない、または値が違うと401になる", async () => {
    expect((await getMe()).status).toBe(401);
    expect((await getMe("raisechat_session=invalid")).status).toBe(401);
  });

  it("期限が切れると使えない", async () => {
    const cookie = cookieFrom(await signUp());
    await getDb().session.updateMany({ data: { expiresAt: new Date(0) } });
    expect((await getMe(cookie)).status).toBe(401);
  });

  it("ログアウトすると、古いCookieは使えず、他の端末はそのまま", async () => {
    const first = cookieFrom(await signUp());
    const second = cookieFrom(await signIn());
    const response = await post(logout, "/api/auth/logout", { cookie: first });
    expect(response.status).toBe(204);
    expect(response.headers.get("set-cookie")).toContain("Max-Age=0");
    expect((await getMe(first)).status).toBe(401);
    expect((await getMe(second)).status).toBe(200);
  });
});
