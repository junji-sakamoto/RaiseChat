import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { ChannelSummary, MessagePage } from "../../src/common/api-types.js";
import { connectReady } from "../support/socket.js";
import { login, startTestApp, type TestApp } from "../support/test-app.js";

type User = Awaited<ReturnType<typeof login>>;

const UNKNOWN_ID = "01900000-0000-7000-8000-000000000000";

let t: TestApp;
let owner: User;
let sato: User;
let suzuki: User;
let outsider: User;
let workspaceId: string;

const workspace = (rest: string) => `/api/workspaces/${workspaceId}${rest}`;
const open = (user: User | undefined, userId: unknown) =>
  t.post(workspace("/dms"), { cookie: user?.cookie, body: { userId } });
const openId = async (user: User, partner: User): Promise<string> =>
  (await open(user, partner.userId)).body.id;
const list = async (user: User) =>
  (await t.get(workspace("/channels"), user.cookie)).body as ChannelSummary[];
const dms = async (user: User) =>
  (await list(user)).filter(({ type }) => type === "DM");
const post = (user: User, channelId: string, body: string) =>
  t.post(`/api/channels/${channelId}/messages`, {
    cookie: user.cookie,
    body: { body },
  });
const reply = (user: User, channelId: string, parentId: string) =>
  t.post(`/api/channels/${channelId}/messages`, {
    cookie: user.cookie,
    body: { body: "返信", parentId },
  });
const replies = (user: User, messageId: string) =>
  t.get(`/api/messages/${messageId}/replies`, user.cookie);
const read = (user: User, channelId: string) =>
  t.get(`/api/channels/${channelId}/messages`, user.cookie);
const bodies = async (user: User, channelId: string) =>
  ((await read(user, channelId)).body as MessagePage).messages.map(
    ({ body }) => body,
  );
const invite = (loginId: string) =>
  t.post(workspace("/members"), { cookie: owner.cookie, body: { loginId } });
const kick = (user: User) =>
  t.delete(workspace(`/members/${user.userId}`), owner.cookie);

beforeAll(async () => {
  t = await startTestApp();
});
afterAll(() => t.app.close());
beforeEach(async () => {
  await t.reset();
  owner = await login(t, "owner");
  sato = await login(t, "sato");
  suzuki = await login(t, "suzuki");
  outsider = await login(t, "outsider");
  const created = await t.post("/api/workspaces", {
    cookie: owner.cookie,
    body: { name: "開発" },
  });
  workspaceId = created.body.id;
  await invite("sato");
  await invite("suzuki");
});

describe("DMを開く", () => {
  it("2人のどちらから開いても同じDMになり、相手の名前が付く", async () => {
    const response = await open(sato, suzuki.userId);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      id: expect.any(String),
      name: null,
      type: "DM",
      isDefault: false,
      partner: {
        id: suzuki.userId,
        loginId: "suzuki",
        displayName: "suzuki",
        isActive: true,
      },
      unreadCount: 0,
      mentionCount: 0,
      threadMentions: [],
    });
    const other = await open(suzuki, sato.userId);
    expect(other.body.id).toBe(response.body.id);
    expect(other.body.partner.loginId).toBe("sato");
    expect(await dms(sato)).toEqual([response.body]);
    expect(await dms(suzuki)).toEqual([other.body]);
  });

  it("2人が同時に開いても、DMは1つだけ作られる", async () => {
    const responses = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        i % 2 ? open(sato, suzuki.userId) : open(suzuki, sato.userId),
      ),
    );
    expect(responses.map(({ status }) => status)).toEqual(
      Array.from({ length: 10 }, () => 200),
    );
    expect(await t.db.channel.count({ where: { type: "DM" } })).toBe(1);
  });

  it("一覧では、チャンネルの後に、相手の名前順で並ぶ", async () => {
    await openId(owner, suzuki);
    await openId(owner, sato);
    const names = (await list(owner)).map(
      ({ name, partner }) => name ?? partner?.loginId,
    );
    expect(names).toEqual(["general", "sato", "suzuki"]);
  });

  it("自分、メンバーでない人、不正なIDを相手にできない", async () => {
    expect((await open(sato, sato.userId)).status).toBe(409);
    expect((await open(sato, outsider.userId)).status).toBe(404);
    expect((await open(sato, UNKNOWN_ID)).status).toBe(404);
    expect((await open(sato, "abc")).status).toBe(400);
    expect((await open(outsider, sato.userId)).status).toBe(404);
    expect((await open(undefined, sato.userId)).status).toBe(401);
    expect(await t.db.channel.count({ where: { type: "DM" } })).toBe(0);
  });

  it("DMを開くのとキックが同時でも、参加だけが残ることはない", async () => {
    for (let i = 0; i < 15; i++) {
      await Promise.all([open(sato, suzuki.userId), kick(suzuki)]);
      expect(
        await t.db.channelMember.count({ where: { userId: suzuki.userId } }),
      ).toBe(0);
      await invite("suzuki");
    }
  });
});

describe("会話と権限", () => {
  it("2人だけが読み書きでき、ほかの人にはオーナーにも存在を知らせない", async () => {
    const id = await openId(sato, suzuki);
    expect((await post(sato, id, "こんにちは")).status).toBe(201);
    expect((await post(suzuki, id, "どうも")).status).toBe(201);
    expect(await bodies(suzuki, id)).toEqual(["どうも", "こんにちは"]);

    const unknown = await read(owner, UNKNOWN_ID);
    for (const user of [owner, outsider]) {
      for (const response of [await read(user, id), await post(user, id, "a")]) {
        expect(response.status).toBe(404);
        expect(response.body).toEqual(unknown.body);
      }
    }
    expect(await dms(owner)).toEqual([]);
    expect(await bodies(sato, id)).toHaveLength(2);
  });

  it("スレッドも2人だけが使える。相手がキックされると、読めるが返信できない", async () => {
    const id = await openId(sato, suzuki);
    const parent = (await post(sato, id, "相談")).body.id as string;
    expect((await reply(suzuki, id, parent)).status).toBe(201);
    expect((await replies(sato, parent)).body.messages).toHaveLength(1);
    for (const user of [owner, outsider]) {
      expect((await replies(user, parent)).status).toBe(404);
      expect((await reply(user, id, parent)).status).toBe(404);
    }
    await kick(suzuki);
    expect((await replies(suzuki, parent)).status).toBe(404);
    expect((await reply(sato, id, parent)).status).toBe(409);
    expect((await replies(sato, parent)).body.messages).toHaveLength(1);
  });

  it("相手がキックされると読めるが送れない。再招待の後に開くと再開する", async () => {
    const id = await openId(sato, suzuki);
    await post(suzuki, id, "前の話");
    await kick(suzuki);
    expect((await read(suzuki, id)).status).toBe(404);
    expect(await bodies(sato, id)).toEqual(["前の話"]);
    expect(await dms(sato)).toMatchObject([
      { id, partner: { loginId: "suzuki", isActive: false } },
    ]);
    const refused = await post(sato, id, "a");
    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe("PARTNER_LEFT");
    expect((await open(sato, suzuki.userId)).status).toBe(404);

    await invite("suzuki");
    expect(await dms(suzuki)).toEqual([]);
    expect(await openId(sato, suzuki)).toBe(id);
    expect(await dms(sato)).toMatchObject([{ partner: { isActive: true } }]);
    expect((await post(sato, id, "おかえり")).status).toBe(201);
    expect(await bodies(suzuki, id)).toEqual(["おかえり", "前の話"]);
  });
});

describe("配信", () => {
  it("新しいDMとメッセージは、2人だけに届く", async () => {
    const a = await connectReady(t.url, sato.cookie);
    const b = await connectReady(t.url, suzuki.cookie);
    const c = await connectReady(t.url, owner.cookie);
    const id = await openId(sato, suzuki);
    // 2回目に開いても、知らせは増えない
    await openId(suzuki, sato);
    const message = (await post(sato, id, "やあ")).body;
    const expected = [
      ["channel:joined", { workspaceId }],
      ["message:created", { workspaceId, message }],
    ];
    await expect.poll(() => a.events).toEqual(expected);
    await expect.poll(() => b.events).toEqual(expected);
    expect(c.events).toEqual([]);
    for (const { socket } of [a, b, c]) socket.disconnect();
  });
});
