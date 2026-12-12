import { io as connect, type Socket } from "socket.io-client";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { SessionService } from "../../src/auth/session.service.js";
import { startTestApp, type TestApp } from "../support/test-app.js";

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp();
});
afterAll(() => t.app.close());
beforeEach(() => t.reset());

/** 接続を試し、結果が出るまで待つ */
async function tryConnect(headers: Record<string, string> = {}) {
  const socket: Socket = connect(t.url, {
    forceNew: true,
    reconnection: false,
    extraHeaders: headers,
  });
  const error = await new Promise<string | null>((resolve) => {
    socket.once("connect", () => resolve(null));
    socket.once("connect_error", (e) => resolve(e.message));
  });
  return { socket, error };
}

async function login() {
  const user = await t.db.user.upsert({
    where: { loginId: "tanaka" },
    update: {},
    create: { loginId: "tanaka", displayName: "tanaka", passwordHash: "-" },
  });
  const token = await t.app.get(SessionService).create(user.id);
  return `raisechat_session=${token}`;
}

it("ログインしていないと接続できない", async () => {
  expect((await tryConnect()).error).toBe("UNAUTHORIZED");
  expect((await tryConnect({ cookie: "raisechat_session=bad" })).error).toBe(
    "UNAUTHORIZED",
  );
});

it("別のサイトからは、ログイン中でも接続できない", async () => {
  const cookie = await login();
  const { error } = await tryConnect({ cookie, origin: "https://evil.example" });
  expect(error).not.toBeNull();
});

it("ログアウトすると、そのログインの接続だけが切れる", async () => {
  const first = await login();
  const second = await login();
  const a = await tryConnect({ cookie: first, origin: t.url });
  const b = await tryConnect({ cookie: second });
  expect([a.error, b.error]).toEqual([null, null]);

  const disconnected = new Promise((resolve) =>
    a.socket.once("disconnect", resolve),
  );
  await t.post("/api/auth/logout", { cookie: first });
  await disconnected;
  expect(b.socket.connected).toBe(true);
  b.socket.disconnect();
});
