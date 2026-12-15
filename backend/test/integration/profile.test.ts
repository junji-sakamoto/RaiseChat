import { existsSync } from "node:fs";
import { join } from "node:path";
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
import type {
  Me,
  MessagePage,
  WorkspaceMember,
} from "../../src/common/api-types.js";
import { connectReady, nextEvent } from "../support/socket.js";
import { login, startTestApp, type TestApp } from "../support/test-app.js";
import { TEST_UPLOAD_DIR } from "../support/test-storage.js";

type User = Awaited<ReturnType<typeof login>>;

const MB = 1024 * 1024;
const UNKNOWN_ID = "01900000-0000-7000-8000-000000000000";

/** 中身の先頭だけ本物のPNGにした、指定の大きさのデータ */
const png = (size = 64) => {
  const data = Buffer.alloc(size);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(data);
  return data;
};
const mp4 = () => {
  const data = Buffer.alloc(64);
  Buffer.from("\0\0\0\x18ftypisom", "latin1").copy(data);
  return data;
};

const profile = {
  displayName: "田中 太郎",
  statusEmoji: "🍵",
  statusText: "休憩中",
};

let t: TestApp;
let owner: User;
let sato: User;
let outsider: User;
let workspaceId: string;

const update = (user: User | undefined, body: unknown) =>
  t.patch("/api/me", { cookie: user?.cookie, body });

const putAvatar = (user: User | undefined, data: Buffer = png()) =>
  t.put("/api/me/avatar", user?.cookie).attach("file", data, "me.png");

const me = async (user: User) => (await t.get("/api/me", user.cookie)).body as Me;

/** アバターのURLを開く(?v= の付いたまま) */
const openAvatar = (viewer: User, url: string) => t.get(url, viewer.cookie);

const avatarKey = async (user: User) =>
  (
    await t.db.user.findUniqueOrThrow({
      where: { id: user.userId },
      select: { avatarKey: true },
    })
  ).avatarKey;

const stored = (key: string) => existsSync(join(TEST_UPLOAD_DIR, key));

beforeAll(async () => {
  t = await startTestApp();
});
afterAll(() => t.app.close());
beforeEach(async () => {
  await t.reset();
  owner = await login(t, "owner");
  sato = await login(t, "sato");
  outsider = await login(t, "outsider");
  const created = await t.post("/api/workspaces", {
    cookie: owner.cookie,
    body: { name: "開発" },
  });
  workspaceId = created.body.id;
  await t.post(`/api/workspaces/${workspaceId}/members`, {
    cookie: owner.cookie,
    body: { loginId: "sato" },
  });
});

describe("表示名とステータス", () => {
  it("変えると、すぐに /api/me と、メンバー一覧と、メッセージに出る", async () => {
    // 1回読んで、ログイン確認の結果をRedisに覚えさせておく
    expect((await me(owner)).displayName).toBe("owner");

    const response = await update(owner, profile);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      id: owner.userId,
      loginId: "owner",
      avatarUrl: null,
      ...profile,
    });
    expect(await me(owner)).toEqual(response.body);

    const members = await t.get(
      `/api/workspaces/${workspaceId}/members`,
      sato.cookie,
    );
    expect(
      (members.body as WorkspaceMember[]).find(({ id }) => id === owner.userId),
    ).toMatchObject(profile);

    const channels = await t.get(
      `/api/workspaces/${workspaceId}/channels`,
      owner.cookie,
    );
    const general = channels.body[0].id as string;
    await t.post(`/api/channels/${general}/messages`, {
      cookie: owner.cookie,
      body: { body: "こんにちは" },
    });
    const page = await t.get(`/api/channels/${general}/messages`, sato.cookie);
    expect((page.body as MessagePage).messages[0].author).toEqual(
      response.body,
    );
  });

  it("ステータスは空にすると消え、前後の空白は除く", async () => {
    await update(owner, profile);
    const response = await update(owner, {
      displayName: "  田中  ",
      statusEmoji: "",
      statusText: " ",
    });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      displayName: "田中",
      statusEmoji: null,
      statusText: null,
    });
  });

  it("絵文字は、肌の色などを組み合わせたものも1つと数える", async () => {
    const response = await update(owner, { ...profile, statusEmoji: "👍🏽" });
    expect(response.status).toBe(200);
    expect(response.body.statusEmoji).toBe("👍🏽");
  });

  it.each([
    ["表示名が空", { displayName: " " }, "displayName"],
    ["表示名が31文字", { displayName: "あ".repeat(31) }, "displayName"],
    ["表示名に改行", { displayName: "田中\n太郎" }, "displayName"],
    ["絵文字が2つ", { statusEmoji: "🍵🍵" }, "statusEmoji"],
    ["絵文字でない", { statusEmoji: "a" }, "statusEmoji"],
    ["文が101文字", { statusText: "あ".repeat(101) }, "statusText"],
  ])("断る: %s", async (_, change, field) => {
    const response = await update(owner, { ...profile, ...change });
    expect(response.status).toBe(400);
    expect(response.body.error.fields).toHaveProperty(field);
    expect((await me(owner)).displayName).toBe("owner");
  });

  it("30文字と100文字までは受け付ける", async () => {
    const response = await update(owner, {
      displayName: "あ".repeat(30),
      statusEmoji: "🍵",
      statusText: "あ".repeat(100),
    });
    expect(response.status).toBe(200);
  });

  it("ログインしていなければ断る", async () => {
    expect((await update(undefined, profile)).status).toBe(401);
    expect((await putAvatar(undefined)).status).toBe(401);
    expect((await t.delete("/api/me/avatar")).status).toBe(401);
    expect((await t.get(`/api/users/${owner.userId}/avatar`)).status).toBe(
      401,
    );
  });
});

describe("アバター", () => {
  it("置くと、本人と同じワークスペースの人が見られる", async () => {
    const data = png();
    const response = await putAvatar(owner, data);
    expect(response.status).toBe(200);
    const { avatarUrl } = response.body as Me;
    expect(avatarUrl).toMatch(
      new RegExp(`^/api/users/${owner.userId}/avatar\\?v=.+\\.png$`),
    );
    expect((await me(owner)).avatarUrl).toBe(avatarUrl);

    for (const viewer of [owner, sato]) {
      const opened = await openAvatar(viewer, avatarUrl!);
      expect(opened.status).toBe(200);
      expect(opened.get("Content-Type")).toBe("image/png");
      expect(opened.get("Content-Security-Policy")).toBe("sandbox");
      expect(Buffer.compare(opened.body as Buffer, data)).toBe(0);
    }
  });

  it("置き換えると、URLが変わり、古いファイルは消える", async () => {
    const first = (await putAvatar(owner)).body as Me;
    const firstKey = (await avatarKey(owner))!;
    expect(stored(firstKey)).toBe(true);

    const second = (await putAvatar(owner)).body as Me;
    expect(second.avatarUrl).not.toBe(first.avatarUrl);
    expect(stored(firstKey)).toBe(false);
    expect(stored((await avatarKey(owner))!)).toBe(true);
  });

  it("外すと、ファイルが消え、見られなくなる", async () => {
    const { avatarUrl } = (await putAvatar(owner)).body as Me;
    const key = (await avatarKey(owner))!;

    const removed = await t.delete("/api/me/avatar", owner.cookie);
    expect(removed.status).toBe(200);
    expect(removed.body.avatarUrl).toBeNull();
    expect(stored(key)).toBe(false);
    expect((await openAvatar(sato, avatarUrl!)).status).toBe(404);
  });

  it("断る: 別のワークスペースの人と、アバターがない人と、いない人", async () => {
    const { avatarUrl } = (await putAvatar(owner)).body as Me;
    const responses = [
      await openAvatar(outsider, avatarUrl!),
      await t.get(`/api/users/${sato.userId}/avatar`, owner.cookie),
      await t.get(`/api/users/${UNKNOWN_ID}/avatar`, owner.cookie),
    ];
    for (const response of responses) {
      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe("NOT_FOUND");
      // ファイル用の見出しは残さず、画面全体と同じCSPに戻す
      expect(response.get("Content-Security-Policy")).not.toBe("sandbox");
      expect(response.get("Content-Security-Policy")).toContain(
        "script-src 'self'",
      );
    }
  });

  it("キックされると、見られなくなる", async () => {
    const { avatarUrl } = (await putAvatar(owner)).body as Me;
    await t.delete(
      `/api/workspaces/${workspaceId}/members/${sato.userId}`,
      owner.cookie,
    );
    expect((await openAvatar(sato, avatarUrl!)).status).toBe(404);
  });

  it.each([
    ["動画", mp4(), 400, "UNSUPPORTED_FILE"],
    ["文字", Buffer.from("<svg onload=alert(1)>"), 400, "UNSUPPORTED_FILE"],
    ["5MBを超える画像", png(5 * MB + 1), 413, "FILE_TOO_LARGE"],
    ["もっと大きな画像", png(6 * MB), 413, "TOO_LARGE"],
  ] as const)("断る: %s", async (_, data, status, code) => {
    const response = await putAvatar(owner, data);
    expect(response.status).toBe(status);
    expect(response.body.error.code).toBe(code);
    expect(await avatarKey(owner)).toBeNull();
  });

  it("5MBちょうどは受け付ける", async () => {
    expect((await putAvatar(owner, png(5 * MB))).status).toBe(200);
  });

  it("ファイルがなければ断る", async () => {
    const response = await t.put("/api/me/avatar", owner.cookie);
    expect(response.status).toBe(400);
  });
});

describe("配信", () => {
  it("本人と同じワークスペースの人に1回ずつ届き、関係ない人には届かない", async () => {
    const connections = await Promise.all(
      [owner, sato, outsider].map((user) => connectReady(t.url, user.cookie)),
    );
    const [ownerSide, satoSide] = connections.map(({ socket }) =>
      nextEvent(socket, "user:updated"),
    );
    const response = await update(owner, profile);
    const expected = { user: response.body as Me };
    expect(await ownerSide).toEqual(expected);
    expect(await satoSide).toEqual(expected);

    // 届くはずのものが届いた後で、余分なものがないかを見る
    await new Promise((resolve) => setTimeout(resolve, 100));
    const counts = connections.map(
      ({ events }) => events.filter(([name]) => name === "user:updated").length,
    );
    expect(counts).toEqual([1, 1, 0]);
    for (const { socket } of connections) socket.disconnect();
  });
});

describe("Redisを使えないとき", () => {
  let broken: TestApp;
  beforeAll(async () => {
    vi.stubEnv("REDIS_URL", "redis://127.0.0.1:1");
    vi.spyOn(console, "error").mockImplementation(() => {});
    broken = await startTestApp();
  });
  afterAll(async () => {
    await broken.app.close();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });
  afterEach(() => vi.clearAllMocks());

  it("変更でき、すぐに反映される", async () => {
    const user = await login(broken, "owner");
    const response = await broken.patch("/api/me", {
      cookie: user.cookie,
      body: profile,
    });
    expect(response.status).toBe(200);
    const read = await broken.get("/api/me", user.cookie);
    expect(read.body).toMatchObject(profile);
  });
});
