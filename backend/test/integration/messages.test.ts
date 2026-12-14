import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type {
  Message,
  MessagePage,
  ThreadPage,
} from "../../src/common/api-types.js";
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
const reply = (user: User | undefined, parent: Message, body: string) =>
  t.post(`/api/channels/${parent.channelId}/messages`, {
    cookie: user?.cookie,
    body: { body, parentId: parent.id },
  });
const sendReply = async (user: User, parent: Message, body: string) => {
  const response = await reply(user, parent, body);
  expect(response.status).toBe(201);
  return response.body as Message;
};
const replies = (user: User | undefined, id: string, before?: string) =>
  t.get(
    `/api/messages/${id}/replies${before ? `?before=${before}` : ""}`,
    user?.cookie,
  );
const thread = async (user: User, id: string) =>
  (await replies(user, id)).body as ThreadPage;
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

describe("スレッド", () => {
  it("返信は元のメッセージの下に入り、会話には件数だけが出る", async () => {
    const parent = await send(owner, general, "相談です");
    expect(parent).toMatchObject({ parentId: null, replyCount: 0 });
    const first = await sendReply(member, parent, "はい");
    expect(first).toMatchObject({ parentId: parent.id, replyCount: 0 });
    const second = await sendReply(owner, parent, "では");

    const found = await thread(member, parent.id);
    expect(found.messages).toEqual([second, first]);
    expect(found.hasMore).toBe(false);
    expect(found.parent).toMatchObject({ id: parent.id, replyCount: 2 });
    expect((await page(member, general)).messages).toEqual([found.parent]);
  });

  it("返信を削除すると件数が減る。編集では変わらない", async () => {
    const parent = await send(owner, general, "a");
    const { id } = await sendReply(member, parent, "b");
    await sendReply(member, parent, "c");
    await edit(member, id, "d");
    expect((await thread(owner, parent.id)).parent.replyCount).toBe(2);
    await remove(member, id);
    const found = await thread(owner, parent.id);
    expect(found.parent.replyCount).toBe(1);
    expect(found.messages).toMatchObject([
      { body: "c" },
      { body: "", isDeleted: true },
    ]);
  });

  it("元のメッセージを削除しても返信は残り、続けられる", async () => {
    const parent = await send(owner, general, "a");
    await sendReply(member, parent, "b");
    await remove(owner, parent.id);
    await sendReply(owner, parent, "c");
    const found = await thread(member, parent.id);
    expect(found.parent).toMatchObject({
      body: "",
      isDeleted: true,
      replyCount: 2,
    });
    expect(found.messages.map(({ body }) => body)).toEqual(["c", "b"]);
  });

  it("返信への返信と、別のチャンネルのメッセージへの返信を断る", async () => {
    const parent = await send(owner, general, "a");
    const child = await sendReply(owner, parent, "b");
    expect((await reply(owner, child, "c")).status).toBe(409);
    expect((await replies(owner, child.id)).status).toBe(404);

    const elsewhere = { ...parent, channelId: secret };
    expect((await reply(owner, elsewhere, "c")).status).toBe(404);
    expect((await reply(owner, { ...parent, id: UNKNOWN_ID }, "c")).status).toBe(
      404,
    );
    expect((await reply(owner, { ...parent, id: "abc" }, "c")).status).toBe(400);
    expect(await t.db.message.count()).toBe(2);
  });

  it("50件ずつ読める。続きの位置に、スレッドの外のメッセージは使えない", async () => {
    const parent = await send(owner, general, "a");
    await t.db.message.createMany({
      data: Array.from({ length: 60 }, (_, i) => ({
        channelId: general,
        authorId: owner.userId,
        parentId: parent.id,
        body: String(i),
        createdAt: new Date(Date.UTC(2026, 0, 1, 0, i)),
      })),
    });
    const latest = await thread(owner, parent.id);
    expect(latest.hasMore).toBe(true);
    expect(latest.messages).toHaveLength(50);
    const last = latest.messages.at(-1)?.id;
    const older = (await replies(owner, parent.id, last)).body as ThreadPage;
    expect(older.hasMore).toBe(false);
    expect(older.messages.map(({ body }) => body)).toEqual(
      Array.from({ length: 10 }, (_, i) => String(9 - i)),
    );
    expect((await replies(owner, parent.id, parent.id)).status).toBe(404);
    expect((await list(owner, general, last)).status).toBe(404);
  });

  it("同時に返信や削除をしても、番号が一番大きい配信の件数が正しい", async () => {
    const a = await connectReady(t.url, owner.cookie);
    const parent = await send(owner, general, "a");
    const old = await Promise.all(
      Array.from({ length: 4 }, () => sendReply(member, parent, "前")),
    );
    await Promise.all([
      ...Array.from({ length: 6 }, () => sendReply(owner, parent, "後")),
      ...old.map(({ id }) => remove(member, id)),
    ]);
    const updates = () =>
      a.events
        .filter(([name]) => name === "message:updated")
        .map(([, data]) => (data as { message: Message }).message);
    await expect.poll(updates).toHaveLength(14);
    const newest = updates().toSorted((x, y) => y.revision - x.revision)[0];
    expect(newest).toMatchObject({ id: parent.id, revision: 14, replyCount: 6 });
    expect((await thread(owner, parent.id)).parent).toEqual(newest);
    a.socket.disconnect();
  });
});

describe("権限", () => {
  it("参加していない人は、スレッドを読むことも返信することもできない", async () => {
    const inGeneral = await send(owner, general, "a");
    const inOpen = await send(owner, open, "a");
    const inSecret = await send(owner, secret, "a");
    expect((await replies(undefined, inGeneral.id)).status).toBe(401);
    expect((await reply(undefined, inGeneral, "b")).status).toBe(401);

    // メッセージのIDを知っていても、存在しないときと同じ返事をする
    const unknown = await replies(member, UNKNOWN_ID);
    expect(unknown.status).toBe(404);
    const refuse = async (user: User, parent: Message, status: number) => {
      const response = await replies(user, parent.id);
      expect(response.status).toBe(404);
      expect(response.body).toEqual(unknown.body);
      expect((await reply(user, parent, "b")).status).toBe(status);
    };
    await refuse(member, inOpen, 403);
    await refuse(member, inSecret, 404);
    await refuse(outsider, inGeneral, 404);
    await kick(member);
    await refuse(member, inGeneral, 404);
    // 参加しているチャンネルを経由しても、別のチャンネルには返信できない
    const bypass = { ...inSecret, channelId: general };
    expect((await reply(owner, bypass, "b")).status).toBe(404);
    expect(await t.db.message.count()).toBe(3);
  });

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

  it("返信すると、返信と、件数の変わった元のメッセージが、参加者だけに届く", async () => {
    const inSecret = await send(owner, secret, "ないしょ");
    const parent = await send(owner, general, "a");
    const b = await connectReady(t.url, member.cookie);
    await sendReply(owner, inSecret, "ないしょの返信");
    const child = await sendReply(owner, parent, "b");
    const before = (await thread(owner, parent.id)).parent;
    const deleted = (await remove(owner, child.id)).body;
    const after = (await thread(owner, parent.id)).parent;
    expect([before.replyCount, after.replyCount]).toEqual([1, 0]);
    await expect
      .poll(() => b.events)
      .toEqual([
        ["message:created", { workspaceId, message: child }],
        ["message:updated", { workspaceId, message: before }],
        ["message:deleted", { workspaceId, message: deleted }],
        ["message:updated", { workspaceId, message: after }],
      ]);
    b.socket.disconnect();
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
