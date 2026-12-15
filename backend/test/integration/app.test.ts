import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { startTestApp, type TestApp } from "../support/test-app.js";

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp();
});
afterAll(() => t.app.close());

it("データベースとRedisにつながっていることを、ログインなしで確かめられる", async () => {
  const response = await t.get("/api/health");
  expect(response.status).toBe(200);
  expect(response.body).toEqual({
    status: "ok",
    database: "ok",
    redis: "ok",
  });
});

it("存在しないAPIには、決まった形で404を返す", async () => {
  const response = await t.get("/api/unknown");
  expect(response.status).toBe(404);
  expect(response.body.error.code).toBe("NOT_FOUND");
});

it("予想外のエラーの詳細を、利用者に見せない", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const find = vi
    .spyOn(t.db.session, "findFirst")
    .mockRejectedValueOnce(new Error("secret-detail"));
  const response = await t.get("/api/me", "raisechat_session=any");
  expect(response.status).toBe(500);
  expect(response.text).not.toContain("secret-detail");
  expect(log).toHaveBeenCalled();
  find.mockRestore();
  log.mockRestore();
});

it("安全のためのヘッダーを付ける", async () => {
  const response = await t.get("/api/health");
  expect(response.get("X-Frame-Options")).toBe("DENY");
  expect(response.get("X-Content-Type-Options")).toBe("nosniff");
  expect(response.get("X-Powered-By")).toBeUndefined();
  // 外のサイトのスクリプトや、埋め込みを許さない
  const csp = response.get("Content-Security-Policy") ?? "";
  expect(csp).toContain("script-src 'self'");
  expect(csp).toContain("frame-ancestors 'none'");
});
