import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  it,
  vi,
} from "vitest";
import { SessionService } from "../../src/auth/session.service.js";
import {
  channelRoom,
  RealtimeGateway,
  workspaceRoom,
} from "../../src/realtime/realtime.gateway.js";
import {
  connectReady,
  nextEvent,
  tryConnect as connectTo,
} from "../support/socket.js";
import { login as loginTo, startTestApp, type TestApp } from "../support/test-app.js";

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp();
});
afterAll(() => t.app.close());
beforeEach(() => t.reset());
afterEach(() => {
  vi.restoreAllMocks();
});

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

it("つなぐ途中でログアウトしても、接続が残らない", async () => {
  const { cookie } = await loginTo(t);
  const sessions = t.app.get(SessionService);
  const original = sessions.find.bind(sessions);
  // ログイン確認が済んでから接続が完了するまでの間に、ログアウトさせる
  vi.spyOn(sessions, "find").mockImplementationOnce(async (token) => {
    const found = await original(token);
    await t.post("/api/auth/logout", { cookie });
    return found;
  });
  const { socket } = await tryConnect({ cookie });
  await vi.waitFor(() => expect(socket.connected).toBe(false));
});

it("ログインの期限が切れた接続だけを切る", async () => {
  const first = await loginTo(t);
  await t.db.session.updateMany({
    data: { expiresAt: new Date(Date.now() + 500) },
  });
  const second = await loginTo(t);
  const a = await connectReady(t.url, first.cookie);
  const b = await connectReady(t.url, second.cookie);
  const gateway = t.app.get(RealtimeGateway);
  gateway.disconnectExpired();
  expect(a.socket.connected).toBe(true);

  await new Promise((resolve) => setTimeout(resolve, 600));
  const disconnected = nextEvent(a.socket, "disconnect");
  gateway.disconnectExpired();
  await disconnected;
  expect(b.socket.connected).toBe(true);
  b.socket.disconnect();
});

/** オーナーとメンバーが1人ずついるワークスペースを、APIで作る */
async function setUp() {
  const owner = await loginTo(t, "owner");
  const member = await loginTo(t, "member");
  const created = await t.post("/api/workspaces", {
    cookie: owner.cookie,
    body: { name: "開発" },
  });
  const workspaceId = created.body.id as string;
  const members = `/api/workspaces/${workspaceId}/members`;
  const invite = () =>
    t.post(members, { cookie: owner.cookie, body: { loginId: "member" } });
  const kick = () => t.delete(`${members}/${member.userId}`, owner.cookie);
  const { id: channelId } = await t.db.channel.findFirstOrThrow({
    where: { workspaceId },
  });
  const rooms = [workspaceRoom(workspaceId), channelRoom(channelId)];
  const count = () => {
    const { adapter } = t.app.get(RealtimeGateway).server.sockets;
    return rooms.map((room) => adapter.rooms.get(room)?.size ?? 0);
  };
  return { owner, member, workspaceId, invite, kick, count };
}

it("つなぐと、所属するワークスペースとチャンネルの部屋にだけ入る", async () => {
  const { owner, member, count } = await setUp();
  const b = await connectReady(t.url, member.cookie);
  expect(count()).toEqual([0, 0]);
  const a = await connectReady(t.url, owner.cookie);
  expect(count()).toEqual([1, 1]);
  a.socket.disconnect();
  b.socket.disconnect();
});

it("招待とキックが相手にすぐ届き、キックの後の配信は届かない", async () => {
  const { owner, member, workspaceId, invite, kick, count } = await setUp();
  const a = await connectReady(t.url, owner.cookie);
  const b = await connectReady(t.url, member.cookie);
  const data = { workspaceId };

  await invite();
  await vi.waitFor(() =>
    expect(b.events).toEqual([
      ["workspace:joined", data],
      ["workspace:members-changed", data],
    ]),
  );
  expect(count()).toEqual([2, 2]);

  b.events.length = 0;
  await kick();
  await vi.waitFor(() =>
    expect(a.events).toEqual([
      ["workspace:members-changed", data],
      ["workspace:members-changed", data],
    ]),
  );
  expect(b.events).toEqual([["workspace:removed", data]]);
  expect(count()).toEqual([1, 1]);
  a.socket.disconnect();
  b.socket.disconnect();
});

it("部屋を更新できないときは、その人の接続を切る", async () => {
  const { owner, member, invite, kick } = await setUp();
  await invite();
  const a = await connectReady(t.url, owner.cookie);
  const b = await connectReady(t.url, member.cookie);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(t.db.workspaceMember, "findMany").mockRejectedValueOnce(
    new Error("test"),
  );
  const disconnected = nextEvent(b.socket, "disconnect");
  expect((await kick()).status).toBe(204);
  await disconnected;
  expect(a.socket.connected).toBe(true);
  a.socket.disconnect();
});
