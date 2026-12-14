import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { login, startTestApp, type TestApp } from "../support/test-app.js";

type User = Awaited<ReturnType<typeof login>>;

const UNKNOWN_ID = "01900000-0000-7000-8000-000000000000";

let t: TestApp;
let owner: User;
let member: User;
let outsider: User;
let workspaceId: string;

const path = (rest = "") => `/api/workspaces/${workspaceId}${rest}`;
const create = (user: User, name: unknown = "開発チーム") =>
  t.post("/api/workspaces", { cookie: user.cookie, body: { name } });
const invite = (user: User, loginId: string) =>
  t.post(path("/members"), { cookie: user.cookie, body: { loginId } });
const kick = (user: User, userId: string) =>
  t.delete(path(`/members/${userId}`), user.cookie);

beforeAll(async () => {
  t = await startTestApp();
});
afterAll(() => t.app.close());
beforeEach(async () => {
  await t.reset();
  owner = await login(t, "owner");
  member = await login(t, "member");
  outsider = await login(t, "outsider");
  workspaceId = (await create(owner)).body.id;
  expect((await invite(owner, "member")).status).toBe(201);
});

describe("作成と一覧", () => {
  it("作成者がオーナーになり、general に参加する", async () => {
    const list = await t.get("/api/workspaces", owner.cookie);
    expect(list.body).toEqual([
      { id: workspaceId, name: "開発チーム", isOwner: true },
    ]);
    const channels = await t.get(path("/channels"), owner.cookie);
    expect(channels.body).toEqual([
      {
        id: expect.any(String),
        name: "general",
        type: "PUBLIC",
        isDefault: true,
        partner: null,
        unreadCount: 0,
        mentionCount: 0,
        threadMentions: [],
      },
    ]);
  });

  it("所属していないワークスペースは、一覧に出ない", async () => {
    const list = await t.get("/api/workspaces", outsider.cookie);
    expect(list.body).toEqual([]);
  });

  it("名前の前後の空白を除き、ルールに合わない名前を断る", async () => {
    expect((await create(owner, "  営業  ")).body.name).toBe("営業");
    expect((await create(owner, "あ".repeat(50))).status).toBe(201);
    for (const name of ["", "   ", "あ".repeat(51), "a\nb", "a\u0000b", 1]) {
      const response = await create(owner, name);
      expect(response.status).toBe(400);
      expect(response.body.error.fields).toHaveProperty("name");
    }
  });
});

describe("メンバー", () => {
  it("メンバーの一覧で、オーナーが分かり、秘密の情報は含まない", async () => {
    const response = await t.get(path("/members"), member.cookie);
    expect(response.body).toEqual([
      expect.objectContaining({ loginId: "owner", isOwner: true }),
      expect.objectContaining({ loginId: "member", isOwner: false }),
    ]);
    expect(response.text).not.toContain("passwordHash");
  });

  it("招待された人は、すぐにメンバーになり general に参加する", async () => {
    const list = await t.get("/api/workspaces", member.cookie);
    expect(list.body).toEqual([
      { id: workspaceId, name: "開発チーム", isOwner: false },
    ]);
    const channels = await t.get(path("/channels"), member.cookie);
    expect(channels.body).toHaveLength(1);
  });

  it("存在しない人、すでにメンバーの人、形の違うIDは招待できない", async () => {
    for (const [loginId, status] of [
      ["nobody", 404],
      ["member", 409],
      ["owner", 409],
      ["BAD ID", 400],
    ] as const) {
      const response = await invite(owner, loginId);
      expect(response.status).toBe(status);
      expect(response.body.error.fields).toHaveProperty("loginId");
    }
  });

  it("同時に2回招待しても、1回だけ成功する", async () => {
    const responses = await Promise.all([
      invite(owner, "outsider"),
      invite(owner, "outsider"),
    ]);
    const statuses = responses.map((r) => r.status);
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.filter((s) => s === 409)).toHaveLength(1);
  });

  it("キックすると、所属とすべての参加が消え、何も見られなくなる", async () => {
    const secret = await t.db.channel.create({
      data: {
        workspaceId,
        type: "PRIVATE",
        name: "secret",
        members: { create: [{ userId: member.userId }] },
      },
    });
    expect((await kick(owner, member.userId)).status).toBe(204);
    expect((await t.get(path("/channels"), member.cookie)).status).toBe(404);
    expect((await t.get("/api/workspaces", member.cookie)).body).toEqual([]);

    // 再び招待しても、プライベートチャンネルには戻らない
    await invite(owner, "member");
    const channels = await t.get(path("/channels"), member.cookie);
    expect(channels.body).toHaveLength(1);
    expect(channels.body[0].id).not.toBe(secret.id);
  });

  it("キックしても、他のワークスペースの所属は残る", async () => {
    const other = (await create(member, "別")).body.id;
    await kick(owner, member.userId);
    const list = await t.get("/api/workspaces", member.cookie);
    expect(list.body).toEqual([{ id: other, name: "別", isOwner: true }]);
    const channels = await t.get(
      `/api/workspaces/${other}/channels`,
      member.cookie,
    );
    expect(channels.body).toHaveLength(1);
  });

  it("オーナー自身と、メンバーでない人はキックできない", async () => {
    expect((await kick(owner, owner.userId)).status).toBe(409);
    expect((await kick(owner, outsider.userId)).status).toBe(404);
    expect((await t.get(path("/members"), owner.cookie)).body).toHaveLength(2);
  });
});

describe("権限", () => {
  const requests = (cookie?: string) => ({
    members: () => t.get(path("/members"), cookie),
    channels: () => t.get(path("/channels"), cookie),
    invite: () =>
      t.post(path("/members"), { cookie, body: { loginId: "outsider" } }),
    kick: () => t.delete(path(`/members/${member.userId}`), cookie),
  });
  const unchanged = async () => {
    const response = await t.get(path("/members"), owner.cookie);
    expect(response.body.map((m: { loginId: string }) => m.loginId)).toEqual([
      "owner",
      "member",
    ]);
  };

  it("ログインしていないと、どれも使えない", async () => {
    const all = Object.values(requests());
    for (const send of all) expect((await send()).status).toBe(401);
    expect((await t.get("/api/workspaces")).status).toBe(401);
    const created = await t.post("/api/workspaces", { body: { name: "x" } });
    expect(created.status).toBe(401);
    await unchanged();
  });

  it("所属していない人には、存在しないときと同じ返事をする", async () => {
    for (const send of Object.values(requests(outsider.cookie))) {
      const real = await send();
      const realId = workspaceId;
      workspaceId = UNKNOWN_ID;
      const unknown = await send();
      workspaceId = realId;
      expect(real.status).toBe(404);
      expect(real.body).toEqual(unknown.body);
    }
    await unchanged();
  });

  it("メンバーは、招待とキックができない", async () => {
    const { invite, kick } = requests(member.cookie);
    expect((await invite()).status).toBe(403);
    expect((await kick()).status).toBe(403);
    await unchanged();
  });

  it("別のワークスペースのオーナーでも、操作できない", async () => {
    await create(outsider, "別");
    const { invite, kick } = requests(outsider.cookie);
    expect((await invite()).status).toBe(404);
    expect((await kick()).status).toBe(404);
    await unchanged();
  });

  it("IDの形が違うと、エラーの詳細を出さずに400を返す", async () => {
    const response = await t.get("/api/workspaces/abc/members", owner.cookie);
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("INVALID_INPUT");
    const bad = await t.delete(path("/members/abc"), owner.cookie);
    expect(bad.status).toBe(400);
  });
});
