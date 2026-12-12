import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { tryConnect as connectTo } from "../support/socket.js";
import { login as loginTo, startTestApp, type TestApp } from "../support/test-app.js";

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp();
});
afterAll(() => t.app.close());
beforeEach(() => t.reset());

const tryConnect = (headers?: Record<string, string>) =>
  connectTo(t.url, headers);
const login = async () => (await loginTo(t)).cookie;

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
