import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  cookieFrom,
  setCookie,
  startTestApp,
  type TestApp,
} from "../support/test-app.js";

const account = { loginId: "tanaka", password: "correct-password" };

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp();
});
afterAll(() => t.app.close());
beforeEach(() => t.reset());

const signUp = () => t.post("/api/auth/register", { body: account });
const signIn = (body: unknown = account) => t.post("/api/auth/login", { body });
const getMe = (cookie?: string) => t.get("/api/me", cookie);

describe("新規登録", () => {
  it("登録すると、そのままログイン状態になる", async () => {
    const response = await signUp();
    expect(response.status).toBe(201);

    const current = await getMe(cookieFrom(response));
    expect(current.status).toBe(200);
    expect(current.get("Cache-Control")).toBe("no-store");
    expect(current.body).toMatchObject({
      loginId: "tanaka",
      displayName: "tanaka",
    });
    expect(current.body).not.toHaveProperty("passwordHash");
  });

  it("パスワードとCookieの値を、そのままDBに保存しない", async () => {
    const token = cookieFrom(await signUp()).split("=")[1];
    const user = await t.db.user.findFirstOrThrow({
      include: { sessions: true },
    });
    expect(token).toBeTruthy();
    expect(JSON.stringify(user)).not.toContain(account.password);
    expect(JSON.stringify(user)).not.toContain(token);
  });

  it("CookieをJavaScriptから読めない設定にする", async () => {
    const cookie = setCookie(await signUp());
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
  });

  it("使われているIDでは登録できない", async () => {
    await signUp();
    const response = await signUp();
    expect(response.status).toBe(409);
    expect(response.body.error.fields).toHaveProperty("loginId");
    expect(await t.db.user.count()).toBe(1);
  });

  it("ルールに合わない入力を、項目ごとの理由つきで断る", async () => {
    const response = await t.post("/api/auth/register", {
      body: { loginId: "A", password: "short" },
    });
    expect(response.status).toBe(400);
    expect(Object.keys(response.body.error.fields).sort()).toEqual([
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
    expect(wrongId.body).toEqual(wrongPassword.body);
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
    expect(Number(response.get("Retry-After"))).toBeGreaterThan(0);
  });

  it("接続元のヘッダーを偽装しても、回数の制限を避けられない", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      const response = await signIn({ ...account, password: "wrong" })
        .set("X-Forwarded-For", `203.0.113.${i}`)
        .set("CF-Connecting-IP", `203.0.113.${i}`);
      statuses.push(response.status);
    }
    expect(statuses).toEqual([401, 401, 401, 401, 401, 429]);
  });

  it("別のサイトからの送信を断る", async () => {
    for (const origin of ["https://evil.example", null]) {
      const response = await t.post("/api/auth/login", {
        body: account,
        origin,
      });
      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe("INVALID_ORIGIN");
    }
  });

  it("JSONでないデータと、大きすぎるデータを断る", async () => {
    const send = (body: string, type = "application/json") =>
      t.post("/api/auth/login").set("Content-Type", type).send(body);
    const broken = await send("{");
    expect(broken.status).toBe(400);
    expect(broken.body.error.code).toBe("INVALID_INPUT");
    expect((await send("a=1", "text/plain")).status).toBe(400);
    const large = await send(JSON.stringify("a".repeat(70_000)));
    expect(large.status).toBe(413);
    expect(large.body.error.code).toBe("TOO_LARGE");
  });
});

describe("ログイン状態", () => {
  it("Cookieがない、または値が違うと401になる", async () => {
    const response = await getMe();
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHORIZED");
    expect((await getMe("raisechat_session=invalid")).status).toBe(401);
  });

  it("期限が切れると使えない", async () => {
    const cookie = cookieFrom(await signUp());
    await t.db.session.updateMany({ data: { expiresAt: new Date(0) } });
    expect((await getMe(cookie)).status).toBe(401);
  });

  it("ログアウトすると、古いCookieは使えず、他の端末はそのまま", async () => {
    const first = cookieFrom(await signUp());
    const second = cookieFrom(await signIn());
    const response = await t.post("/api/auth/logout", { cookie: first });
    expect(response.status).toBe(204);
    expect(setCookie(response)).toContain("Max-Age=0");
    expect((await getMe(first)).status).toBe(401);
    expect((await getMe(second)).status).toBe(200);
  });
});
