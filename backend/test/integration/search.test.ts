import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Message, MessagePage } from "../../src/common/api-types.js";
import { login, startTestApp, type TestApp } from "../support/test-app.js";

type User = Awaited<ReturnType<typeof login>>;

let t: TestApp;
let owner: User;
let member: User;
let third: User;
let outsider: User;
let workspaceId: string;
let general: string;
let open: string;
let secret: string;

const workspace = (id: string, rest: string) => `/api/workspaces/${id}${rest}`;
const invite = (id: string, loginId: string) =>
  t.post(workspace(id, "/members"), {
    cookie: owner.cookie,
    body: { loginId },
  });
const createChannel = async (name: string, type: string): Promise<string> =>
  (
    await t.post(workspace(workspaceId, "/channels"), {
      cookie: owner.cookie,
      body: { name, type },
    })
  ).body.id;
const startDm = async (user: User, partner: User): Promise<string> =>
  (
    await t.post(workspace(workspaceId, "/dms"), {
      cookie: user.cookie,
      body: { userId: partner.userId },
    })
  ).body.id;
const send = async (
  user: User,
  channelId: string,
  body: string,
  parentId?: string,
): Promise<Message> => {
  const response = await t.post(`/api/channels/${channelId}/messages`, {
    cookie: user.cookie,
    body: { body, parentId },
  });
  expect(response.status).toBe(201);
  return response.body as Message;
};
const search = (user: User | undefined, q: string, id = workspaceId) =>
  t.get(
    workspace(id, `/search?q=${encodeURIComponent(q)}`),
    user?.cookie,
  );
const found = async (user: User, q: string) => {
  const response = await search(user, q);
  expect(response.status).toBe(200);
  return (response.body as MessagePage).messages.map(({ body }) => body);
};

beforeAll(async () => {
  t = await startTestApp();
});
afterAll(() => t.app.close());
beforeEach(async () => {
  await t.reset();
  owner = await login(t, "owner");
  member = await login(t, "member");
  third = await login(t, "third");
  outsider = await login(t, "outsider");
  workspaceId = (
    await t.post("/api/workspaces", {
      cookie: owner.cookie,
      body: { name: "開発" },
    })
  ).body.id;
  await invite(workspaceId, "member");
  await invite(workspaceId, "third");
  const channels = await t.get(
    workspace(workspaceId, "/channels"),
    owner.cookie,
  );
  general = channels.body[0].id;
  open = await createChannel("質問", "PUBLIC");
  secret = await createChannel("運営", "PRIVATE");
});

describe("見つかるもの", () => {
  it("参加しているチャンネル、自分のDM、スレッドの返信から、本文の部分一致で新しい順に探す", async () => {
    const parent = await send(owner, general, "明日の会議です");
    await send(member, general, "会議室はどこ?", parent.id);
    const dm = await startDm(member, owner);
    await send(owner, dm, "会議の資料を送ります");
    await send(owner, general, "関係ない話");
    const response = await search(member, "会議");
    expect(response.status).toBe(200);
    const { messages, hasMore } = response.body as MessagePage;
    expect(hasMore).toBe(false);
    expect(messages.map(({ body }) => body)).toEqual([
      "会議の資料を送ります",
      "会議室はどこ?",
      "明日の会議です",
    ]);
    // 会話と同じ形で返す。返信には元のメッセージのIDが入る
    expect(messages[1]).toMatchObject({
      channelId: general,
      parentId: parent.id,
      author: { loginId: "member" },
    });
    expect(messages[2]).toMatchObject({ id: parent.id, replyCount: 1 });
  });

  it("英字の大文字と小文字を区別しない。前後の空白は無視する", async () => {
    await send(owner, general, "Release の手順");
    expect(await found(member, "release")).toEqual(["Release の手順"]);
    expect(await found(member, "  RELEASE  ")).toEqual(["Release の手順"]);
  });

  it("% と _ と \\ は、記号そのものとして探す", async () => {
    await send(owner, general, "進捗は50%です");
    await send(owner, general, "file_name.txt");
    await send(owner, general, "C:\\Users");
    await send(owner, general, "abc");
    expect(await found(member, "%")).toEqual(["進捗は50%です"]);
    expect(await found(member, "_")).toEqual(["file_name.txt"]);
    expect(await found(member, "\\")).toEqual(["C:\\Users"]);
  });

  it("50件まで返し、さらにあれば hasMore で知らせる", async () => {
    const data = (length: number) =>
      Array.from({ length }, (_, i) => ({
        channelId: general,
        authorId: owner.userId,
        body: `メモ${i}`,
        createdAt: new Date(Date.UTC(2026, 0, 1, 0, i)),
      }));
    await t.db.message.createMany({ data: data(50) });
    let page = (await search(member, "メモ")).body as MessagePage;
    expect(page.messages).toHaveLength(50);
    expect(page.hasMore).toBe(false);

    await t.db.message.createMany({ data: data(51) });
    page = (await search(member, "メモ")).body as MessagePage;
    expect(page.messages).toHaveLength(50);
    expect(page.hasMore).toBe(true);
  });
});

describe("出ないもの", () => {
  it("参加していないチャンネル、他人のDM、別のワークスペース、削除済みは出ない", async () => {
    await send(owner, open, "秘密A 未参加の公開チャンネル");
    await send(owner, secret, "秘密A 未参加のプライベート");
    const othersDm = await startDm(owner, third);
    await send(owner, othersDm, "秘密A 他人のDM");
    const deleted = await send(member, general, "秘密A 削除済み");
    expect(
      (await t.delete(`/api/messages/${deleted.id}`, member.cookie)).status,
    ).toBe(200);
    // 別のワークスペースには、member も参加している
    const otherWorkspace = (
      await t.post("/api/workspaces", {
        cookie: owner.cookie,
        body: { name: "別" },
      })
    ).body.id;
    await invite(otherWorkspace, "member");
    const otherGeneral = (
      await t.get(workspace(otherWorkspace, "/channels"), owner.cookie)
    ).body[0].id;
    await send(owner, otherGeneral, "秘密A 別のワークスペース");

    expect(await found(member, "秘密A")).toEqual([]);
    // 作った本人には、削除済み以外が見える
    expect(await found(owner, "秘密A")).toHaveLength(3);
  });

  it("チャンネルを抜けると出なくなる。参加すると、過去の分も出る", async () => {
    await send(owner, open, "参加前の投稿");
    expect(await found(member, "参加前")).toEqual([]);
    const join = await t.post(`/api/channels/${open}/join`, {
      cookie: member.cookie,
    });
    expect(join.status).toBeLessThan(300);
    expect(await found(member, "参加前")).toEqual(["参加前の投稿"]);
  });

  it("メンバーでない人、キックされた人、ログインしていない人は使えない", async () => {
    await send(member, general, "見えてはいけない");
    const outsiderResponse = await search(outsider, "見えて");
    expect(outsiderResponse.status).toBe(404);
    // 存在しないワークスペースと同じ返事をする
    const unknown = await search(
      outsider,
      "見えて",
      "01900000-0000-7000-8000-000000000000",
    );
    expect(unknown.status).toBe(404);
    expect(outsiderResponse.body).toEqual(unknown.body);

    await t.delete(
      workspace(workspaceId, `/members/${member.userId}`),
      owner.cookie,
    );
    expect((await search(member, "見えて")).status).toBe(404);
    expect((await search(undefined, "見えて")).status).toBe(401);
  });
});

describe("入力の検証", () => {
  it("空、空白だけ、長すぎる言葉、保存できない文字、不正なIDを断る", async () => {
    for (const q of ["", "  \n ", "あ".repeat(101), "a\0b"]) {
      const response = await search(member, q);
      expect(response.status).toBe(400);
      expect(response.body.error.fields).toHaveProperty("q");
    }
    expect((await t.get(workspace(workspaceId, "/search"), member.cookie)).status).toBe(400);
    expect((await search(member, "a", "abc")).status).toBe(400);
    expect((await search(member, "あ".repeat(100))).status).toBe(200);
  });
});
