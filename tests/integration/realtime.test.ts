import { createServer, type Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { io as connect, type Socket } from "socket.io-client";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { createSession, findSession } from "@/server/auth/session";
import { getDb } from "@/server/db";
import { disconnectSession, getIo, startRealtime } from "@/server/realtime/io";
import { resetAll } from "./helpers";

let httpServer: HttpServer;
let url: string;

beforeAll(async () => {
  httpServer = createServer();
  startRealtime(httpServer);
  await new Promise<void>((resolve) => httpServer.listen(0, resolve));
  url = `http://localhost:${(httpServer.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await getIo().close();
  await getDb().$disconnect();
});
beforeEach(resetAll);

/** 接続を試し、結果が出るまで待つ */
async function tryConnect(headers: Record<string, string> = {}) {
  const socket: Socket = connect(url, {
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
  const user = await getDb().user.upsert({
    where: { loginId: "tanaka" },
    update: {},
    create: { loginId: "tanaka", displayName: "tanaka", passwordHash: "-" },
  });
  const token = await createSession(user.id);
  const session = await findSession(token);
  return { cookie: `raisechat_session=${token}`, sessionId: session!.id };
}

it("ログインしていないと接続できない", async () => {
  expect((await tryConnect()).error).toBe("UNAUTHORIZED");
  expect((await tryConnect({ cookie: "raisechat_session=bad" })).error).toBe(
    "UNAUTHORIZED",
  );
});

it("別のサイトからは、ログイン中でも接続できない", async () => {
  const { cookie } = await login();
  const { error } = await tryConnect({ cookie, origin: "https://evil.example" });
  expect(error).not.toBeNull();
});

it("ログアウトすると、そのログインの接続だけが切れる", async () => {
  const first = await login();
  const second = await login();
  const a = await tryConnect({ cookie: first.cookie, origin: url });
  const b = await tryConnect({ cookie: second.cookie });
  expect([a.error, b.error]).toEqual([null, null]);

  const disconnected = new Promise((resolve) =>
    a.socket.once("disconnect", resolve),
  );
  disconnectSession(first.sessionId);
  await disconnected;
  expect(b.socket.connected).toBe(true);
  b.socket.disconnect();
});
