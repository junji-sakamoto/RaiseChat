import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { ChannelSummary, Message } from "../../src/common/api-types.js";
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
  // 同じ時刻にならないようにする。既読は時刻で比べる
  await new Promise((resolve) => setTimeout(resolve, 2));
  return response.body as Message;
};
const edit = (user: User, id: string, body: string) =>
  t.patch(`/api/messages/${id}`, { cookie: user.cookie, body: { body } });
const remove = (user: User, id: string) =>
  t.delete(`/api/messages/${id}`, user.cookie);
const read = (user: User | undefined, channelId: string, messageId: string) =>
  t.post(`/api/channels/${channelId}/read`, {
    cookie: user?.cookie,
    body: { messageId },
  });
const invite = (loginId: string) =>
  t.post(`/api/workspaces/${workspaceId}/members`, {
    cookie: owner.cookie,
    body: { loginId },
  });
const createChannel = async (type: "PUBLIC" | "PRIVATE"): Promise<string> =>
  (
    await t.post(`/api/workspaces/${workspaceId}/channels`, {
      cookie: owner.cookie,
      body: { name: type, type },
    })
  ).body.id;
/** 一覧に出る件数。[未読, メンション, スレッドの中のメンション] */
const counts = async (user: User, channelId = general) => {
  const { body } = await t.get(
    `/api/workspaces/${workspaceId}/channels`,
    user.cookie,
  );
  const channel = (body as ChannelSummary[]).find(({ id }) => id === channelId);
  if (!channel) throw new Error("チャンネルが一覧にありません");
  const { unreadCount, mentionCount, threadMentions } = channel;
  return [unreadCount, mentionCount, threadMentions];
};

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

describe("未読", () => {
  it("他人の投稿だけを、チャンネルごとに数える", async () => {
    const first = await send(owner, general, "a");
    await send(owner, general, "b");
    await send(sato, general, "c");
    await send(sato, dm, "d");
    // 返信は数えない
    await send(owner, general, "返信", first.id);
    expect(await counts(owner)).toEqual([1, 0, []]);
    expect(await counts(sato)).toEqual([2, 0, []]);
    expect(await counts(suzuki)).toEqual([3, 0, []]);
    expect(await counts(sato, dm)).toEqual([0, 0, []]);
    expect(await counts(suzuki, dm)).toEqual([1, 0, []]);

    await remove(owner, first.id);
    expect(await counts(sato)).toEqual([1, 0, []]);
  });

  it("参加する前の投稿は数えない", async () => {
    await send(owner, general, "前の話");
    await invite("outsider");
    expect(await counts(outsider)).toEqual([0, 0, []]);
    await send(owner, general, "ようこそ");
    expect(await counts(outsider)).toEqual([1, 0, []]);
  });

  it("読んだところまでが既読になり、前には戻らない。他の人には影響しない", async () => {
    const first = await send(owner, general, "a");
    const second = await send(owner, general, "b");
    await send(owner, general, "c");
    expect((await read(sato, general, second.id)).status).toBe(204);
    expect(await counts(sato)).toEqual([1, 0, []]);
    expect((await read(sato, general, first.id)).status).toBe(204);
    expect(await counts(sato)).toEqual([1, 0, []]);
    expect(await counts(suzuki)).toEqual([3, 0, []]);
  });

  it("参加していない人は既読にできない。別のチャンネルのメッセージも使えない", async () => {
    const inGeneral = await send(owner, general, "a");
    const inDm = await send(sato, dm, "b");
    const open = await createChannel("PUBLIC");
    const secret = await createChannel("PRIVATE");
    const inOpen = await send(owner, open, "c");
    const inSecret = await send(owner, secret, "d");

    expect((await read(undefined, general, inGeneral.id)).status).toBe(401);
    expect((await read(sato, open, inOpen.id)).status).toBe(403);
    for (const [user, channelId, messageId] of [
      [sato, secret, inSecret.id],
      [owner, dm, inDm.id],
      [outsider, general, inGeneral.id],
      // 参加しているチャンネルでも、その中にないメッセージ
      [owner, general, inDm.id],
      [owner, general, UNKNOWN_ID],
    ] as const) {
      expect((await read(user, channelId, messageId)).status).toBe(404);
    }
    expect((await read(sato, general, "abc")).status).toBe(400);
  });
});

describe("メンションの件数", () => {
  it("呼ばれた人だけに数え、チャンネルを読むと消える", async () => {
    await send(owner, general, "@sato");
    const last = await send(owner, general, "@sato @owner");
    expect(await counts(sato)).toEqual([2, 2, []]);
    expect(await counts(suzuki)).toEqual([2, 0, []]);
    // 自分で自分を呼んでも、数えない
    expect(await counts(owner)).toEqual([0, 0, []]);
    await read(sato, general, last.id);
    expect(await counts(sato)).toEqual([0, 0, []]);
  });

  it("編集と削除に合わせて変わる。読んだものは、編集しても未読に戻らない", async () => {
    const { id } = await send(owner, general, "a");
    await read(sato, general, id);
    await edit(owner, id, "@sato");
    expect(await counts(sato)).toEqual([0, 1, []]);
    await read(sato, general, id);
    await edit(owner, id, "@sato @suzuki @owner");
    expect(await counts(sato)).toEqual([0, 0, []]);
    expect(await counts(suzuki)).toEqual([1, 1, []]);
    expect(await counts(owner)).toEqual([0, 0, []]);
    await edit(owner, id, "@sato");
    expect(await counts(suzuki)).toEqual([1, 0, []]);

    const other = await send(owner, general, "@suzuki");
    await remove(owner, other.id);
    expect(await counts(suzuki)).toEqual([1, 0, []]);
  });

  it("スレッドの中のメンションは、そのスレッドを読むまで残る", async () => {
    const a = await send(owner, general, "a");
    const b = await send(owner, general, "b");
    const inB = await send(owner, general, "@sato", b.id);
    const first = await send(owner, general, "@sato", a.id);
    const second = await send(owner, general, "@sato", a.id);
    await read(sato, general, b.id);
    const thread = (parentId: string, count: number) => ({ parentId, count });
    expect(await counts(sato)).toEqual([0, 0, [thread(b.id, 1), thread(a.id, 2)]]);
    await read(sato, general, first.id);
    expect(await counts(sato)).toEqual([0, 0, [thread(b.id, 1), thread(a.id, 1)]]);
    await read(sato, general, second.id);
    expect(await counts(sato)).toEqual([0, 0, [thread(b.id, 1)]]);
    await read(sato, general, inB.id);
    expect(await counts(sato)).toEqual([0, 0, []]);
  });

  it("スレッドを読んでも、チャンネルの未読は残る", async () => {
    const parent = await send(owner, general, "@sato");
    const reply = await send(owner, general, "@sato", parent.id);
    await read(sato, general, reply.id);
    expect(await counts(sato)).toEqual([1, 1, []]);
  });
});

it("件数が変わったことは、本人だけに届く", async () => {
  const a = await connectReady(t.url, sato.cookie);
  const b = await connectReady(t.url, suzuki.cookie);
  const names = ({ events }: typeof a) =>
    events.map(([name]) => name).filter((name) => name === "unread:changed");

  const { id } = await send(owner, general, "@sato");
  await expect.poll(() => names(a)).toHaveLength(1);
  expect(a.events).toContainEqual(["unread:changed", { workspaceId }]);
  // 宛先のままの編集では届かず、取り消すと届く
  await edit(owner, id, "@sato さん");
  await edit(owner, id, "なし");
  await expect.poll(() => names(a)).toHaveLength(2);
  // 読むと届く。すでに読んでいれば届かない
  await read(sato, general, id);
  await read(sato, general, id);
  await send(owner, general, "おわり");
  await expect
    .poll(() => a.events.at(-1))
    .toMatchObject(["message:created", { message: { body: "おわり" } }]);
  expect(names(a)).toHaveLength(3);
  await expect.poll(() => b.events.at(-1)?.[0]).toBe("message:created");
  expect(names(b)).toEqual([]);
  for (const { socket } of [a, b]) socket.disconnect();
});
