import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { RateLimitService } from "../../src/auth/rate-limit.service.js";
import { SessionService } from "../../src/auth/session.service.js";
import {
  RealtimeGateway,
  userRoom,
  workspaceRoom,
} from "../../src/realtime/realtime.gateway.js";
import { startRedisProxy } from "../support/redis-proxy.js";
import { connectReady, nextEvent, tryConnect } from "../support/socket.js";
import {
  cookieFrom,
  login,
  startTestApp,
  type TestApp,
} from "../support/test-app.js";

const account = { loginId: "tanaka", password: "correct-password" };
const wrong = { ...account, password: "wrong" };

const getMe = async (t: TestApp, cookie: string) =>
  (await t.get("/api/me", cookie)).status;
const signIn = async (t: TestApp, body: unknown) =>
  (await t.post("/api/auth/login", { body })).status;

/** 招待とキックで、相手が部屋に出入りすることを確かめる。つなぐ先は別のサーバーでもよい */
async function checkKick(t: TestApp, connectedTo: TestApp) {
  const owner = await login(t, "owner");
  const member = await login(t, "member");
  const created = await t.post("/api/workspaces", {
    cookie: owner.cookie,
    body: { name: "開発" },
  });
  const workspaceId = created.body.id as string;
  const members = `/api/workspaces/${workspaceId}/members`;
  const { socket } = await connectReady(connectedTo.url, member.cookie);
  const { adapter } = connectedTo.app.get(RealtimeGateway).server.sockets;
  const size = () => adapter.rooms.get(workspaceRoom(workspaceId))?.size ?? 0;

  await t.post(members, {
    cookie: owner.cookie,
    body: { loginId: "member" },
  });
  await vi.waitFor(() => expect(size()).toBe(1));
  const removed = nextEvent(socket, "workspace:removed");
  await t.delete(`${members}/${member.userId}`, owner.cookie);
  expect(await removed).toEqual({ workspaceId });
  await vi.waitFor(() => expect(size()).toBe(0));
  socket.disconnect();
}

// 配信の仕組みだけを確かめるため、テスト用の名前で送る
function emit(t: TestApp, userId: string, value: string) {
  const { server } = t.app.get(RealtimeGateway);
  (server.to(userRoom(userId)) as unknown as {
    emit(name: string, value: string): void;
  }).emit("test", value);
}

describe("サーバーが2台のとき", () => {
  let a: TestApp;
  let b: TestApp;
  beforeAll(async () => {
    [a, b] = [await startTestApp(), await startTestApp()];
  });
  afterAll(async () => {
    await a.app.close();
    await b.app.close();
  });
  beforeEach(() => a.reset());
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("片方からの配信が、もう片方につないだ人に1回だけ届く", async () => {
    const { cookie, userId } = await login(a);
    const { socket } = await tryConnect(b.url, { cookie });
    const received: unknown[] = [];
    socket.on("test", (value) => received.push(value));
    emit(a, userId, "1");
    emit(a, userId, "2");
    await vi.waitFor(() => expect(received).toEqual(["1", "2"]));
    socket.disconnect();
  });

  it("片方でログアウトすると、もう片方の接続も切れ、APIも使えない", async () => {
    const { cookie } = await login(a);
    const { socket } = await tryConnect(b.url, { cookie });
    expect(await getMe(b, cookie)).toBe(200);
    const disconnected = nextEvent(socket, "disconnect");
    await a.post("/api/auth/logout", { cookie });
    await disconnected;
    expect(await getMe(b, cookie)).toBe(401);
  });

  it("片方でキックすると、もう片方につないだ人も部屋から外れる", async () => {
    await checkKick(a, b);
  });

  it("2回目のログイン確認は、データベースを見ない", async () => {
    const { cookie, token } = await login(a);
    const find = vi.spyOn(a.db.session, "findFirst");
    const first = await a.get("/api/me", cookie);
    const second = await a.get("/api/me", cookie);
    expect(second.body).toEqual(first.body);
    expect(find).toHaveBeenCalledTimes(1);

    const keys = await a.redis.attempt((redis) => redis.keys("*"));
    expect(keys).toHaveLength(1);
    expect(keys?.[0]).not.toContain(token);
  });

  it("確認の途中でログアウトされても、古い状態を書き戻さない", async () => {
    const { cookie, token } = await login(a);
    const sessions = a.app.get(SessionService);
    const original = a.db.session.findFirst.bind(a.db.session);
    vi.spyOn(a.db.session, "findFirst").mockImplementationOnce((async (
      args: Parameters<typeof original>[0],
    ) => {
      const found = await original(args);
      await b.app.get(SessionService).delete(token);
      return found;
    }) as never);
    await sessions.find(token);
    expect(await getMe(a, cookie)).toBe(401);
  });

  it("ログインの期限を過ぎてまで、覚えておかない", async () => {
    const { cookie } = await login(a);
    await a.db.session.updateMany({
      data: { expiresAt: new Date(Date.now() + 1000) },
    });
    expect(await getMe(a, cookie)).toBe(200);
    await new Promise((resolve) => setTimeout(resolve, 1100));
    expect(await getMe(a, cookie)).toBe(401);
  });

  it("試行回数を共有し、起動し直しても数え直しにならない", async () => {
    const statuses = await Promise.all(
      [a, b, a, b, a, b].map((t) => signIn(t, wrong)),
    );
    expect(statuses.filter((s) => s === 401)).toHaveLength(5);
    expect(statuses.filter((s) => s === 429)).toHaveLength(1);

    const restarted = await startTestApp();
    expect(await signIn(restarted, wrong)).toBe(429);
    await restarted.app.close();
  });

  it("試行回数は時間がたつと消え、成功した分は数えない", async () => {
    const limiter = a.app.get(RateLimitService).registerByIp;
    const key = "rate:register-ip:x";
    await limiter.consume("x");
    await limiter.consume("x");
    await limiter.refund("x");
    const [count, ttl] = await Promise.all([
      a.redis.attempt((redis) => redis.get(key)),
      a.redis.attempt((redis) => redis.pttl(key)),
    ]);
    expect(count).toBe("1");
    expect(ttl).toBeGreaterThan(0);
    await limiter.reset("x");
    expect(await a.redis.attempt((redis) => redis.exists(key))).toBe(0);
  });
});

describe("Redisを使えないとき", () => {
  const unhandled = vi.fn();
  beforeAll(() => {
    process.on("unhandledRejection", unhandled);
  });
  afterAll(() => {
    process.off("unhandledRejection", unhandled);
  });
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  /** 登録、配信、ログアウト、ログイン、回数の制限が、Redisなしで動くことを確かめる */
  async function checkBasics(t: TestApp) {
    const registered = await t.post("/api/auth/register", { body: account });
    expect(registered.status).toBe(201);
    const cookie = cookieFrom(registered);
    expect(await getMe(t, cookie)).toBe(200);

    const { id } = registered.body as { id: string };
    const { socket, error } = await tryConnect(t.url, { cookie });
    expect(error).toBeNull();
    const received = nextEvent(socket, "test");
    emit(t, id, "hello");
    expect(await received).toBe("hello");

    const disconnected = nextEvent(socket, "disconnect");
    await t.post("/api/auth/logout", { cookie });
    await disconnected;
    expect(await getMe(t, cookie)).toBe(401);

    expect(await signIn(t, account)).toBe(200);
    for (let i = 0; i < 5; i++) expect(await signIn(t, wrong)).toBe(401);
    expect(await signIn(t, wrong)).toBe(429);

    await checkKick(t, t);
  }

  it("設定がなくても動く", async () => {
    vi.stubEnv("REDIS_URL", undefined);
    const t = await startTestApp();
    await t.reset();
    expect((await t.get("/api/health")).body.redis).toBe("off");
    await checkBasics(t);
    await t.app.close();
  });

  it("つながらなくても、起動して動く", async () => {
    vi.stubEnv("REDIS_URL", "redis://:secret@127.0.0.1:1");
    const t = await startTestApp();
    await t.reset();
    const health = await t.get("/api/health");
    expect(health.status).toBe(200);
    expect(health.body.redis).toBe("unavailable");
    await checkBasics(t);
    await t.app.close();
    expect(unhandled).not.toHaveBeenCalled();
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain(
      "secret",
    );
  });

  it.each(["stop", "silence"] as const)(
    "途中で使えなくなっても動き、戻るとまた使う: %s",
    async (failure) => {
      const proxy = await startRedisProxy();
      vi.stubEnv("REDIS_URL", proxy.url);
      const t = await startTestApp();
      await t.reset();
      expect((await t.get("/api/health")).body.redis).toBe("ok");

      proxy[failure]();
      await checkBasics(t);

      proxy.restore();
      await vi.waitFor(
        async () =>
          expect((await t.get("/api/health")).body.redis).toBe("ok"),
        { timeout: 15_000, interval: 200 },
      );
      await t.app.close();
      await proxy.close();
      expect(unhandled).not.toHaveBeenCalled();
    },
    40_000,
  );
});
