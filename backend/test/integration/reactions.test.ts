import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Message, MessagePage } from "../../src/common/api-types.js";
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
let general: string;
let dm: string;

const send = async (
  user: User,
  channelId: string,
  body: string,
  parentId?: string,
) => {
  const response = await t.post(`/api/channels/${channelId}/messages`, {
    cookie: user.cookie,
    body: { body, parentId },
  });
  expect(response.status).toBe(201);
  return response.body as Message;
};
const edit = async (user: User, id: string, body: string) =>
  (await t.patch(`/api/messages/${id}`, { cookie: user.cookie, body: { body } }))
    .body as Message;
const remove = (user: User, id: string) =>
  t.delete(`/api/messages/${id}`, user.cookie);
const url = (id: string, emoji: string) =>
  `/api/messages/${id}/reactions/${encodeURIComponent(emoji)}`;
const react = (user: User | undefined, id: string, emoji: string) =>
  t.put(url(id, emoji), user?.cookie);
const unreact = (user: User | undefined, id: string, emoji: string) =>
  t.delete(url(id, emoji), user?.cookie);
const latest = async (user: User, channelId: string) =>
  (
    (await t.get(`/api/channels/${channelId}/messages`, user.cookie))
      .body as MessagePage
  ).messages[0];
const kick = (user: User) =>
  t.delete(
    `/api/workspaces/${workspaceId}/members/${user.userId}`,
    owner.cookie,
  );
const person = (user: User, loginId: string) => ({
  id: user.userId,
  displayName: loginId,
});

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
  for (const loginId of ["sato", "suzuki"]) {
    await t.post(`/api/workspaces/${workspaceId}/members`, {
      cookie: owner.cookie,
      body: { loginId },
    });
  }
  const channels = await t.get(
    `/api/workspaces/${workspaceId}/channels`,
    owner.cookie,
  );
  general = channels.body[0].id;
  const opened = await t.post(`/api/workspaces/${workspaceId}/dms`, {
    cookie: sato.cookie,
    body: { userId: suzuki.userId },
  });
  dm = opened.body.id;
});

describe("リアクション", () => {
  it("絵文字ごとにまとまり、自分の分だけを外せる", async () => {
    const { id } = await send(owner, general, "a");
    await react(sato, id, "👍");
    await react(owner, id, "❤️");
    const response = await react(owner, id, "👍");
    expect(response.status).toBe(200);
    expect(response.body.reactions).toEqual([
      { emoji: "👍", users: [person(sato, "sato"), person(owner, "owner")] },
      { emoji: "❤️", users: [person(owner, "owner")] },
    ]);
    expect(await latest(suzuki, general)).toEqual(response.body);

    expect((await unreact(owner, id, "👍")).status).toBe(200);
    // 付けていないものを外しても、他人の分は消えない
    expect((await unreact(suzuki, id, "👍")).status).toBe(200);
    expect((await latest(owner, general)).reactions).toEqual([
      { emoji: "👍", users: [person(sato, "sato")] },
      { emoji: "❤️", users: [person(owner, "owner")] },
    ]);
    // 編集した印は付かない
    expect((await latest(owner, general)).editedAt).toBeNull();
  });

  it("同時に何度押しても、1人1回になる", async () => {
    const { id } = await send(owner, general, "a");
    const responses = await Promise.all(
      [owner, sato, suzuki].flatMap((user) =>
        Array.from({ length: 4 }, () => react(user, id, "🎉")),
      ),
    );
    expect(new Set(responses.map(({ status }) => status))).toEqual(
      new Set([200]),
    );
    const { reactions } = await latest(owner, general);
    expect(reactions).toHaveLength(1);
    expect(reactions[0].users).toHaveLength(3);
  });

  it("絵文字1つでないものを断る", async () => {
    const { id } = await send(owner, general, "a");
    for (const bad of ["a", "1", "👍👍", "👍a", "<b>", "❤", "\0"]) {
      expect((await react(owner, id, bad)).status).toBe(400);
    }
    expect((await react(owner, "abc", "👍")).status).toBe(400);
    for (const good of ["👍🏽", "👨‍👩‍👧", "🇯🇵"]) {
      expect((await react(owner, id, good)).status).toBe(200);
    }
    expect(await t.db.reaction.count()).toBe(3);
  });

  it("スレッドの返信にも付けられる", async () => {
    const parent = await send(owner, general, "a");
    const reply = await send(owner, general, "b", parent.id);
    const { body } = await react(sato, reply.id, "👍");
    expect(body).toMatchObject({ id: reply.id, reactions: [{ emoji: "👍" }] });
    expect((await latest(owner, general)).reactions).toEqual([]);
  });

  it("メッセージを削除すると消え、その後は付けられない", async () => {
    const { id } = await send(owner, general, "@sato");
    await react(sato, id, "👍");
    expect((await remove(owner, id)).body).toMatchObject({
      reactions: [],
      mentions: [],
    });
    expect((await react(sato, id, "👍")).status).toBe(409);
    expect((await unreact(sato, id, "👍")).status).toBe(409);
    expect(await t.db.reaction.count()).toBe(0);
    expect(await t.db.mention.count()).toBe(0);
  });

  it("参加していない人は、付けることも外すこともできない", async () => {
    const inDm = await send(sato, dm, "ないしょ");
    const inGeneral = await send(owner, general, "a");
    await react(sato, inDm.id, "👍");
    await react(sato, inGeneral.id, "👍");
    expect((await react(undefined, inGeneral.id, "👍")).status).toBe(401);
    expect((await unreact(undefined, inGeneral.id, "👍")).status).toBe(401);
    await kick(suzuki);
    const unknown = await react(owner, UNKNOWN_ID, "👍");
    expect(unknown.status).toBe(404);
    for (const [user, id] of [
      // オーナーでも、他人のDMには付けられない
      [owner, inDm.id],
      [outsider, inDm.id],
      [outsider, inGeneral.id],
      // キックされた人
      [suzuki, inDm.id],
      [suzuki, inGeneral.id],
    ] as const) {
      for (const response of [
        await react(user, id, "👍"),
        await unreact(user, id, "👍"),
      ]) {
        expect(response.status).toBe(404);
        expect(response.body).toEqual(unknown.body);
      }
    }
    expect(await t.db.reaction.count()).toBe(2);
  });

  it("DMの2人だけに届く。変化がなければ届かない", async () => {
    const { id } = await send(sato, dm, "a");
    const a = await connectReady(t.url, sato.cookie);
    const b = await connectReady(t.url, owner.cookie);
    const added = (await react(suzuki, id, "👍")).body;
    await react(suzuki, id, "👍");
    await unreact(suzuki, id, "🎉");
    const removed = (await unreact(suzuki, id, "👍")).body;
    expect(removed.revision).toBeGreaterThan(added.revision);
    await expect
      .poll(() => a.events)
      .toEqual([
        ["message:updated", { workspaceId, message: added }],
        ["message:updated", { workspaceId, message: removed }],
      ]);
    expect(b.events).toEqual([]);
    for (const { socket } of [a, b]) socket.disconnect();
  });
});

describe("メンション", () => {
  const loginIds = ({ mentions }: Message) =>
    mentions.map(({ loginId }) => loginId).toSorted();

  it("チャンネルの参加者だけが、宛先として保存される", async () => {
    const message = await send(
      owner,
      general,
      "@sato さん、@suzuki さん、@outsider さん、@nobody さん、`@owner`",
    );
    expect(loginIds(message)).toEqual(["sato", "suzuki"]);
    expect(message.mentions).toContainEqual({
      ...person(sato, "sato"),
      loginId: "sato",
    });
    expect(await latest(sato, general)).toEqual(message);
    expect(await t.db.mention.count()).toBe(2);

    // ワークスペースのメンバーでも、DMの当事者でなければ宛先にならない
    expect(loginIds(await send(sato, dm, "@suzuki @owner"))).toEqual(["suzuki"]);
    // スレッドの返信でも使える
    const reply = await send(sato, general, "@owner", message.id);
    expect(loginIds(reply)).toEqual(["owner"]);
  });

  it("編集すると、宛先も変わる", async () => {
    const { id } = await send(owner, general, "@sato");
    expect(loginIds(await edit(owner, id, "@sato @suzuki"))).toEqual([
      "sato",
      "suzuki",
    ]);
    expect(loginIds(await edit(owner, id, "@suzuki"))).toEqual(["suzuki"]);
    expect(loginIds(await edit(owner, id, "なし"))).toEqual([]);
    expect(await t.db.mention.count()).toBe(0);
  });
});
