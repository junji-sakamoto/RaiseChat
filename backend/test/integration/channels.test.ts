import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { connectReady } from "../support/socket.js";
import { login, startTestApp, type TestApp } from "../support/test-app.js";

type User = Awaited<ReturnType<typeof login>>;
type Named = { id: string; name: string };

const UNKNOWN_ID = "01900000-0000-7000-8000-000000000000";

let t: TestApp;
let owner: User;
let member: User;
let outsider: User;
let workspaceId: string;
let general: string;
let open: string;
let secret: string;

const workspace = (rest: string) => `/api/workspaces/${workspaceId}${rest}`;
const create = (user: User | undefined, body: unknown) =>
  t.post(workspace("/channels"), { cookie: user?.cookie, body });
const list = async (user: User) =>
  (await t.get(workspace("/channels"), user.cookie)).body as Named[];
const names = async (user: User) => (await list(user)).map((c) => c.name);
const join = (user: User | undefined, id: string) =>
  t.post(`/api/channels/${id}/join`, { cookie: user?.cookie });
const members = (user: User | undefined, id: string) =>
  t.get(`/api/channels/${id}/members`, user?.cookie);
const invite = (user: User | undefined, id: string, userId: string) =>
  t.post(`/api/channels/${id}/members`, {
    cookie: user?.cookie,
    body: { userId },
  });
const remove = (user: User | undefined, id: string) =>
  t.delete(`/api/channels/${id}`, user?.cookie);
const kick = (userId: string) =>
  t.delete(workspace(`/members/${userId}`), owner.cookie);

beforeAll(async () => {
  t = await startTestApp();
});
afterAll(() => t.app.close());
beforeEach(async () => {
  await t.reset();
  owner = await login(t, "owner");
  member = await login(t, "member");
  outsider = await login(t, "outsider");
  const created = await t.post("/api/workspaces", {
    cookie: owner.cookie,
    body: { name: "開発" },
  });
  workspaceId = created.body.id;
  await t.post(workspace("/members"), {
    cookie: owner.cookie,
    body: { loginId: "member" },
  });
  general = (await list(owner))[0].id;
  open = (await create(owner, { name: "質問", type: "PUBLIC" })).body.id;
  secret = (await create(owner, { name: "運営", type: "PRIVATE" })).body.id;
});

describe("作成と削除", () => {
  it("作った人は自動で参加し、general が先頭に並ぶ", async () => {
    const all = await names(owner);
    expect(all[0]).toBe("general");
    expect(all).toHaveLength(3);
    expect(await names(member)).toEqual(["general"]);
  });

  it("同じ名前は断り、別のワークスペースなら使える", async () => {
    const response = await create(owner, { name: " 質問 ", type: "PRIVATE" });
    expect(response.status).toBe(409);
    expect(response.body.error.fields).toHaveProperty("name");

    const other = await t.post("/api/workspaces", {
      cookie: owner.cookie,
      body: { name: "別" },
    });
    const created = await t.post(`/api/workspaces/${other.body.id}/channels`, {
      cookie: owner.cookie,
      body: { name: "質問", type: "PUBLIC" },
    });
    expect(created.status).toBe(201);
  });

  it("ルールに合わない名前と種類を断る", async () => {
    for (const [body, field] of [
      [{ name: " ", type: "PUBLIC" }, "name"],
      [{ name: "あ".repeat(51), type: "PUBLIC" }, "name"],
      [{ name: "a", type: "DM" }, "type"],
      [{ name: "a" }, "type"],
    ] as const) {
      const response = await create(owner, body);
      expect(response.status).toBe(400);
      expect(response.body.error.fields).toHaveProperty(field);
    }
  });

  it("削除すると、参加も消えて使えなくなる。general は削除できない", async () => {
    expect((await remove(owner, open)).status).toBe(204);
    expect((await members(owner, open)).status).toBe(404);
    expect((await join(member, open)).status).toBe(404);
    expect(
      await t.db.channelMember.count({ where: { channelId: open } }),
    ).toBe(0);
    expect((await remove(owner, general)).status).toBe(409);
    expect(await names(owner)).toEqual(["general", "運営"]);
  });
});

describe("参加と招待", () => {
  it("パブリックの一覧から参加できる。2回目は何も起きない", async () => {
    const browse = async () =>
      (await t.get(workspace("/channels/browse"), member.cookie)).body;
    expect(await browse()).toEqual([
      { id: general, name: "general", joined: true },
      { id: open, name: "質問", joined: false },
    ]);
    expect((await join(member, open)).body).toMatchObject({ id: open });
    expect((await join(member, open)).status).toBe(200);
    expect((await browse())[1].joined).toBe(true);
    const response = await members(member, open);
    expect(
      response.body.map((m: { loginId: string }) => m.loginId),
    ).toEqual(["owner", "member"]);
    expect(response.text).not.toContain("passwordHash");
  });

  it("プライベートチャンネルは、招待されると参加者になる", async () => {
    expect((await invite(owner, secret, member.userId)).status).toBe(204);
    expect(await names(member)).toContain("運営");
    expect((await members(member, secret)).body).toHaveLength(2);
    expect((await invite(owner, secret, member.userId)).status).toBe(409);
  });

  it("パブリックへの招待と、メンバーでない人の招待を断る", async () => {
    expect((await invite(owner, open, member.userId)).status).toBe(409);
    expect((await invite(owner, secret, outsider.userId)).status).toBe(404);
    expect((await invite(owner, secret, UNKNOWN_ID)).status).toBe(404);
    expect((await invite(owner, secret, "abc")).status).toBe(400);
    expect((await members(owner, secret)).body).toHaveLength(1);
  });

  it("参加とキックが同時でも、参加だけが残ることはない", async () => {
    for (let i = 0; i < 15; i++) {
      await Promise.all([
        join(member, open),
        invite(owner, secret, member.userId),
        kick(member.userId),
      ]);
      expect(
        await t.db.channelMember.count({ where: { userId: member.userId } }),
      ).toBe(0);
      await t.post(workspace("/members"), {
        cookie: owner.cookie,
        body: { loginId: "member" },
      });
    }
  });
});

describe("権限", () => {
  const onChannel = (user: User | undefined, id: string) => [
    () => join(user, id),
    () => members(user, id),
    () => invite(user, id, member.userId),
    () => remove(user, id),
  ];
  const unchanged = async () => {
    expect(await names(owner)).toHaveLength(3);
    expect(await names(member)).toEqual(["general"]);
  };

  it("ログインしていないと、どれも使えない", async () => {
    for (const send of onChannel(undefined, open)) {
      expect((await send()).status).toBe(401);
    }
    const created = await create(undefined, { name: "a", type: "PUBLIC" });
    expect(created.status).toBe(401);
    expect((await t.get(workspace("/channels/browse"))).status).toBe(401);
    await unchanged();
  });

  it("部外者には、どのチャンネルも存在しないときと同じ返事をする", async () => {
    const unknown = await members(outsider, UNKNOWN_ID);
    expect(unknown.status).toBe(404);
    for (const id of [general, open, secret]) {
      for (const send of onChannel(outsider, id)) {
        const response = await send();
        expect(response.status).toBe(404);
        expect(response.body).toEqual(unknown.body);
      }
    }
    const created = await create(outsider, { name: "a", type: "PUBLIC" });
    expect(created.status).toBe(404);
    const browse = await t.get(workspace("/channels/browse"), outsider.cookie);
    expect(browse.status).toBe(404);
    await unchanged();
  });

  it("未参加のプライベートチャンネルは、メンバーにも存在を知らせない", async () => {
    const unknown = await members(member, UNKNOWN_ID);
    for (const send of onChannel(member, secret)) {
      const response = await send();
      expect(response.status).toBe(404);
      expect(response.body).toEqual(unknown.body);
    }
    const browse = await t.get(workspace("/channels/browse"), member.cookie);
    expect(browse.text).not.toContain("運営");
    await unchanged();
  });

  it("メンバーは、作成、削除、招待ができない", async () => {
    const created = await create(member, { name: "a", type: "PUBLIC" });
    expect(created.status).toBe(403);
    expect((await remove(member, open)).status).toBe(403);
    // 未参加のパブリックは、名前は見えても中は見られない
    expect((await members(member, open)).status).toBe(403);
    await unchanged();

    await invite(owner, secret, member.userId);
    expect((await invite(member, secret, member.userId)).status).toBe(403);
    expect((await remove(member, secret)).status).toBe(403);
  });

  it("他人のDMは、オーナーにも見えない。当事者でも削除や招待はできない", async () => {
    const dm = await t.db.channel.create({
      data: {
        workspaceId,
        type: "DM",
        members: { create: { userId: member.userId } },
      },
    });
    for (const send of onChannel(owner, dm.id)) {
      expect((await send()).status).toBe(404);
    }
    await t.db.channelMember.create({
      data: { channelId: dm.id, userId: owner.userId },
    });
    expect((await remove(owner, dm.id)).status).toBe(403);
    expect((await invite(owner, dm.id, member.userId)).status).toBe(403);
  });

  it("参加の行だけが残っていても、所属がなければ使えない", async () => {
    await t.db.channelMember.create({
      data: { channelId: secret, userId: outsider.userId },
    });
    expect((await members(outsider, secret)).status).toBe(404);
  });
});

describe("配信", () => {
  it("パブリックの作成と削除は全員に、参加は本人と参加者に届く", async () => {
    const a = await connectReady(t.url, owner.cookie);
    const b = await connectReady(t.url, member.cookie);
    const { body } = await create(owner, { name: "雑談", type: "PUBLIC" });
    const ref = { workspaceId, channelId: body.id as string };
    await join(member, body.id);
    await remove(owner, body.id);
    await expect
      .poll(() => b.events)
      .toEqual([
        ["channel:created", { workspaceId }],
        ["channel:joined", { workspaceId }],
        ["channel:members-changed", ref],
        ["channel:deleted", ref],
      ]);
    await expect.poll(() => a.events.at(-1)?.[0]).toBe("channel:deleted");
    a.socket.disconnect();
    b.socket.disconnect();
  });

  it("プライベートチャンネルのことは、参加者以外に届かない", async () => {
    const b = await connectReady(t.url, member.cookie);
    const first = await create(owner, { name: "秘密1", type: "PRIVATE" });
    await remove(owner, first.body.id);
    expect((await invite(owner, secret, member.userId)).status).toBe(204);
    await remove(owner, secret);
    // 招待される前のことは何も届かず、招待された後のことだけが届く
    const ref = { workspaceId, channelId: secret };
    await expect
      .poll(() => b.events)
      .toEqual([
        ["channel:joined", { workspaceId }],
        ["channel:members-changed", ref],
        ["channel:deleted", ref],
      ]);
    b.socket.disconnect();
  });
});
