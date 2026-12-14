import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Message, MessagePage } from "../../src/common/api-types.js";
import { connectReady } from "../support/socket.js";
import { login, startTestApp, type TestApp } from "../support/test-app.js";

type User = Awaited<ReturnType<typeof login>>;

const UNKNOWN_ID = "01900000-0000-7000-8000-000000000000";

let t: TestApp;
let owner: User;
let member: User;
let outsider: User;
let workspaceId: string;
let general: string;
let open: string;
let secret: string;

const createChannel = async (name: string, type: string): Promise<string> =>
  (
    await t.post(`/api/workspaces/${workspaceId}/channels`, {
      cookie: owner.cookie,
      body: { name, type },
    })
  ).body.id;
const post = (user: User | undefined, channelId: string, body: unknown) =>
  t.post(`/api/channels/${channelId}/messages`, {
    cookie: user?.cookie,
    body: { body },
  });
const send = async (user: User, channelId: string, body: string) =>
  (await post(user, channelId, body)).body as Message;
const list = (user: User | undefined, channelId: string, before?: string) =>
  t.get(
    `/api/channels/${channelId}/messages${before ? `?before=${before}` : ""}`,
    user?.cookie,
  );
const page = async (user: User, channelId: string, before?: string) =>
  (await list(user, channelId, before)).body as MessagePage;
const edit = (user: User | undefined, id: string, body: unknown) =>
  t.patch(`/api/messages/${id}`, { cookie: user?.cookie, body: { body } });
const remove = (user: User | undefined, id: string) =>
  t.delete(`/api/messages/${id}`, user?.cookie);
const kick = (user: User) =>
  t.delete(
    `/api/workspaces/${workspaceId}/members/${user.userId}`,
    owner.cookie,
  );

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
  await t.post(`/api/workspaces/${workspaceId}/members`, {
    cookie: owner.cookie,
    body: { loginId: "member" },
  });
  const channels = await t.get(
    `/api/workspaces/${workspaceId}/channels`,
    owner.cookie,
  );
  general = channels.body[0].id;
  open = await createChannel("質問", "PUBLIC");
  secret = await createChannel("運営", "PRIVATE");
});

describe("送信と取得", () => {
  it("送ったメッセージを、参加者が新しい順に読める", async () => {
    const response = await post(owner, general, "  おはよう\n**資料**です");
    expect(response.status).toBe(201);
    await send(member, general, "了解");
    const { messages, hasMore } = await page(member, general);
    expect(hasMore).toBe(false);
    expect(messages.map(({ body }) => body)).toEqual([
      "了解",
      "  おはよう\n**資料**です",
    ]);
    expect(messages[1]).toEqual(response.body);
    expect(messages[1]).toMatchObject({
      author: { id: owner.userId, loginId: "owner", displayName: "owner" },
      channelId: general,
      editedAt: null,
      isDeleted: false,
    });
    expect(JSON.stringify(messages)).not.toContain("passwordHash");
  });

  it("空、長すぎる、保存できない文字を含む本文を断る", async () => {
    for (const body of ["", " \n ", "あ".repeat(4001), "a\0b", 1, undefined]) {
      const response = await post(owner, general, body);
      expect(response.status).toBe(400);
      expect(response.body.error.fields).toHaveProperty("body");
    }
    expect((await post(owner, general, "あ".repeat(4000))).status).toBe(201);
    expect((await page(owner, general)).messages).toHaveLength(1);
  });

  it("50件ずつ、同じ時刻の投稿も、抜けや重複なく読める", async () => {
    // 1つの時刻に7件ずつ重ね、ページの境目をまたがせる
    await t.db.message.createMany({
      data: Array.from({ length: 120 }, (_, i) => ({
        channelId: general,
        authorId: owner.userId,
        body: String(i),
        createdAt: new Date(Date.UTC(2026, 0, 1, 0, Math.floor(i / 7))),
      })),
    });
    const seen: Message[] = [];
    const sizes: number[] = [];
    let more = true;
    while (more) {
      const { messages, hasMore } = await page(owner, general, seen.at(-1)?.id);
      seen.push(...messages);
      sizes.push(messages.length);
      more = hasMore;
    }
    expect(sizes).toEqual([50, 50, 20]);
    expect(new Set(seen.map(({ id }) => id)).size).toBe(120);
    const times = seen.map(({ createdAt }) => createdAt);
    expect(times).toEqual(times.toSorted().reverse());
  });

  it("ちょうど50件なら、続きはない", async () => {
    await t.db.message.createMany({
      data: Array.from({ length: 50 }, () => ({
        channelId: general,
        authorId: owner.userId,
        body: "a",
      })),
    });
    expect((await page(owner, general)).hasMore).toBe(false);
  });

  it("続きの位置に、別のチャンネルのメッセージや不正なIDは使えない", async () => {
    const other = await send(owner, secret, "a");
    expect((await list(owner, general, other.id)).status).toBe(404);
    expect((await list(owner, general, "abc")).status).toBe(400);
  });
});

describe("編集と削除", () => {
  it("編集すると、本文が変わり、編集日時が付く", async () => {
    const { id } = await send(member, general, "まちがい");
    const response = await edit(member, id, "なおした");
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ id, body: "なおした" });
    expect(response.body.editedAt).not.toBeNull();
    expect((await page(owner, general)).messages).toEqual([response.body]);
    expect((await edit(member, id, " ")).status).toBe(400);
  });

  it("削除すると、行は残るが、本文はデータベースからも消える", async () => {
    const { id } = await send(member, general, "ないしょ");
    const response = await remove(member, id);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ id, body: "", isDeleted: true });
    expect((await page(owner, general)).messages).toEqual([response.body]);
    expect((await t.db.message.findFirstOrThrow()).body).toBe("");

    expect((await edit(member, id, "戻す")).status).toBe(409);
    expect((await remove(member, id)).status).toBe(409);
    expect((await t.db.message.findFirstOrThrow()).body).toBe("");
  });

  it("編集と削除が同時でも、削除したものに本文が戻らない", async () => {
    for (let i = 0; i < 15; i++) {
      const { id } = await send(member, general, "a");
      await Promise.all([edit(member, id, "b"), remove(member, id)]);
      const row = await t.db.message.findUniqueOrThrow({ where: { id } });
      expect(row.body).toBe("");
      expect(row.deletedAt).not.toBeNull();
    }
  });

  it("チャンネルを削除すると、中のメッセージも消える", async () => {
    await send(owner, open, "a");
    await t.delete(`/api/channels/${open}`, owner.cookie);
    expect(await t.db.message.count()).toBe(0);
  });
});

describe("権限", () => {
  it("ログインしていないと、どれも使えない", async () => {
    const { id } = await send(owner, general, "a");
    for (const response of [
      await list(undefined, general),
      await post(undefined, general, "b"),
      await edit(undefined, id, "b"),
      await remove(undefined, id),
    ]) {
      expect(response.status).toBe(401);
    }
    expect((await page(owner, general)).messages).toMatchObject([
      { body: "a", isDeleted: false },
    ]);
  });

  it("他人のメッセージは、オーナーでも編集や削除ができない", async () => {
    const { id } = await send(member, general, "a");
    expect((await edit(owner, id, "b")).status).toBe(403);
    expect((await remove(owner, id)).status).toBe(403);
    expect((await page(member, general)).messages).toMatchObject([
      { body: "a", editedAt: null, isDeleted: false },
    ]);
  });

  it("参加していないチャンネルは、読むことも送ることもできない", async () => {
    const inOpen = await send(owner, open, "a");
    const inSecret = await send(owner, secret, "a");
    for (const [user, channelId, status] of [
      [member, open, 403],
      [member, secret, 404],
      [outsider, general, 404],
      [outsider, open, 404],
      [outsider, secret, 404],
    ] as const) {
      expect((await list(user, channelId)).status).toBe(status);
      expect((await post(user, channelId, "b")).status).toBe(status);
    }
    // メッセージのIDを知っていても、存在しないときと同じ返事をする
    const unknown = await edit(member, UNKNOWN_ID, "b");
    expect(unknown.status).toBe(404);
    for (const user of [member, outsider]) {
      for (const { id } of [inOpen, inSecret]) {
        for (const response of [await edit(user, id, "b"), await remove(user, id)]) {
          expect(response.status).toBe(404);
          expect(response.body).toEqual(unknown.body);
        }
      }
    }
    expect(await t.db.message.count()).toBe(2);
  });

  it("キックされると、自分のメッセージも変えられない。発言は残る", async () => {
    const { id } = await send(member, general, "a");
    await kick(member);
    expect((await list(member, general)).status).toBe(404);
    expect((await post(member, general, "b")).status).toBe(404);
    expect((await edit(member, id, "b")).status).toBe(404);
    expect((await remove(member, id)).status).toBe(404);
    expect((await page(owner, general)).messages).toMatchObject([
      { body: "a", author: { loginId: "member" } },
    ]);
  });
});

describe("配信", () => {
  it("投稿、編集、削除が、本人を含む参加者だけに届く", async () => {
    const a = await connectReady(t.url, owner.cookie);
    const b = await connectReady(t.url, member.cookie);
    const c = await connectReady(t.url, outsider.cookie);
    await send(owner, secret, "ないしょ");
    const created = await send(owner, general, "a");
    const updated = (await edit(owner, created.id, "b")).body;
    const deleted = (await remove(owner, created.id)).body;
    // 届かないはずの「ないしょ」は、先に送ったので、届くなら一番前に入る
    await expect
      .poll(() => b.events)
      .toEqual([
        ["message:created", { workspaceId, message: created }],
        ["message:updated", { workspaceId, message: updated }],
        ["message:deleted", { workspaceId, message: deleted }],
      ]);
    await expect.poll(() => a.events).toHaveLength(4);
    expect(c.events).toEqual([]);
    for (const { socket } of [a, b, c]) socket.disconnect();
  });

  it("キックされた人には、その後のメッセージが届かない", async () => {
    const a = await connectReady(t.url, owner.cookie);
    const b = await connectReady(t.url, member.cookie);
    await send(owner, general, "前");
    await kick(member);
    await send(owner, general, "後");
    await expect
      .poll(() => a.events.filter(([name]) => name === "message:created"))
      .toHaveLength(2);
    expect(b.events.map(([name]) => name)).toEqual([
      "message:created",
      "workspace:removed",
    ]);
    for (const { socket } of [a, b]) socket.disconnect();
  });
});
