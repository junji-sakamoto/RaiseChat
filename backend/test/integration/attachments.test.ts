import { existsSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type {
  Attachment,
  Message,
  MessagePage,
} from "../../src/common/api-types.js";
import { login, startTestApp, type TestApp } from "../support/test-app.js";
import { TEST_UPLOAD_DIR } from "../support/test-storage.js";

type User = Awaited<ReturnType<typeof login>>;

const UNKNOWN_ID = "01900000-0000-7000-8000-000000000000";
const MB = 1024 * 1024;

/** 中身の先頭だけ本物のPNGにした、指定の大きさのデータ */
const png = (size = 64) => {
  const data = Buffer.alloc(size);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(data);
  return data;
};
const mp4 = (size = 64) => {
  const data = Buffer.alloc(size);
  Buffer.from("\0\0\0\x18ftypisom", "latin1").copy(data);
  return data;
};

let t: TestApp;
let owner: User;
let sato: User;
let outsider: User;
let workspaceId: string;
let general: string;
let random: string;

const upload = (
  user: User | undefined,
  channelId: string,
  data: Buffer = png(),
  fileName = "画像.png",
) =>
  t
    .post(`/api/channels/${channelId}/attachments`, { cookie: user?.cookie })
    .attach("file", data, fileName);

const uploaded = async (user: User, channelId: string, data?: Buffer) => {
  const response = await upload(user, channelId, data);
  expect(response.status).toBe(201);
  return response.body as Attachment;
};

const send = (
  user: User,
  channelId: string,
  attachmentIds: string[],
  body = "",
) =>
  t.post(`/api/channels/${channelId}/messages`, {
    cookie: user.cookie,
    body: { body, attachmentIds },
  });

const open = (user: User | undefined, id: string) =>
  t.get(`/api/attachments/${id}`, user?.cookie);

/** 保存先にファイル本体があるか */
const stored = async (id: string) => {
  const { storageKey } = await t.db.attachment.findUniqueOrThrow({
    where: { id },
  });
  return () => existsSync(join(TEST_UPLOAD_DIR, storageKey));
};

beforeAll(async () => {
  t = await startTestApp();
});
afterAll(() => t.app.close());
beforeEach(async () => {
  await t.reset();
  owner = await login(t, "owner");
  sato = await login(t, "sato");
  // 招待するため、登録だけしておく
  await login(t, "suzuki");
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
  // オーナーだけが参加している、パブリックチャンネル
  const made = await t.post(`/api/workspaces/${workspaceId}/channels`, {
    cookie: owner.cookie,
    body: { name: "random", type: "PUBLIC" },
  });
  random = made.body.id;
});

describe("アップロードと表示", () => {
  it("送ると、参加者が開ける。添付だけなら本文は空でよい", async () => {
    const data = png();
    const file = await uploaded(owner, general, data);
    expect(file).toEqual({
      id: file.id,
      fileName: "画像.png",
      mimeType: "image/png",
      size: data.length,
    });

    const sent = await send(owner, general, [file.id]);
    expect(sent.status).toBe(201);
    expect((sent.body as Message).attachments).toEqual([file]);
    const page = await t.get(`/api/channels/${general}/messages`, sato.cookie);
    expect((page.body as MessagePage).messages[0].attachments).toEqual([file]);

    const response = await open(sato, file.id);
    expect(response.status).toBe(200);
    expect(response.get("Content-Type")).toBe("image/png");
    expect(response.get("Content-Security-Policy")).toBe("sandbox");
    expect(response.get("Cache-Control")).toBe("private, max-age=60");
    expect(response.get("Content-Disposition")).toBe(
      `inline; filename*=UTF-8''${encodeURIComponent("画像.png")}`,
    );
    expect(Buffer.compare(response.body as Buffer, data)).toBe(0);
  });

  it("動画は、早送りに使う部分的な読み込みにも応える", async () => {
    const file = await uploaded(owner, general, mp4(1000));
    await send(owner, general, [file.id]);
    const response = await open(owner, file.id).set("Range", "bytes=0-9");
    expect(response.status).toBe(206);
    expect(response.get("Content-Type")).toBe("video/mp4");
    expect(response.get("Content-Range")).toBe("bytes 0-9/1000");
  });

  it("拡張子や送られた種類ではなく、中身で判定する", async () => {
    const text = await upload(owner, general, Buffer.from("<svg>"), "a.png");
    expect(text.status).toBe(400);
    expect(text.body.error.code).toBe("UNSUPPORTED_FILE");
    // 中身がPNGなら、名前が違っても画像として扱う
    const renamed = await upload(owner, general, png(), "memo.txt");
    expect(renamed.body.mimeType).toBe("image/png");
  });

  it("大きさの上限を超えると断る。画像は10MB、動画は25MBまで", async () => {
    expect((await upload(owner, general, png(10 * MB))).status).toBe(201);
    const image = await upload(owner, general, png(10 * MB + 1));
    expect(image.status).toBe(413);
    expect(image.body.error.message).toBe("画像は10MBまでです");
    expect((await upload(owner, general, mp4(25 * MB))).status).toBe(201);
    expect((await upload(owner, general, mp4(25 * MB + 1))).status).toBe(413);
  });

  it("ファイルがなければ断る", async () => {
    const response = await t.post(`/api/channels/${general}/attachments`, {
      cookie: owner.cookie,
    });
    expect(response.status).toBe(400);
  });

  it("日本語の名前を保ち、フォルダの部分は除く", async () => {
    const file = await upload(owner, general, png(), "../../秘密の写真.png");
    expect(file.body.fileName).toBe("秘密の写真.png");
  });
});

describe("断られること", () => {
  it("ログインしていない人は、アップロードも表示もできない", async () => {
    const file = await uploaded(owner, general);
    expect((await upload(undefined, general)).status).toBe(401);
    expect((await open(undefined, file.id)).status).toBe(401);
  });

  it("参加していないチャンネルと、他のワークスペースには、アップロードできない", async () => {
    expect((await upload(sato, random)).status).toBe(403);
    expect((await upload(outsider, general)).status).toBe(404);
    expect((await upload(owner, UNKNOWN_ID)).status).toBe(404);
  });

  it("送る前のファイルは、アップロードした本人だけが開ける", async () => {
    const file = await uploaded(owner, general);
    expect((await open(owner, file.id)).status).toBe(200);
    expect((await open(sato, file.id)).status).toBe(404);
    expect((await open(outsider, file.id)).status).toBe(404);
  });

  it("参加していない人、他のワークスペースの人、キックされた人は開けない", async () => {
    const inRandom = await uploaded(owner, random);
    await send(owner, random, [inRandom.id]);
    const inGeneral = await uploaded(owner, general);
    await send(owner, general, [inGeneral.id]);

    // random に参加していない、同じワークスペースのメンバー
    expect((await open(sato, inRandom.id)).status).toBe(404);
    expect((await open(outsider, inGeneral.id)).status).toBe(404);
    expect((await open(sato, inGeneral.id)).status).toBe(200);
    await t.delete(
      `/api/workspaces/${workspaceId}/members/${sato.userId}`,
      owner.cookie,
    );
    expect((await open(sato, inGeneral.id)).status).toBe(404);
  });

  it("他人のファイル、別のチャンネルのファイル、送信済みのファイルは添付できない", async () => {
    const others = await uploaded(sato, general);
    const elsewhere = await uploaded(owner, random);
    const mine = await uploaded(owner, general);
    await send(owner, general, [mine.id]);
    const fresh = await uploaded(owner, general);

    for (const id of [others.id, elsewhere.id, mine.id, UNKNOWN_ID]) {
      const response = await send(owner, general, [fresh.id, id], "a");
      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe("INVALID_ATTACHMENT");
    }
    // 失敗した送信は取り消され、使えたはずのファイルは送る前のまま残る
    expect((await send(owner, general, [fresh.id])).status).toBe(201);
    expect((await open(sato, others.id)).status).toBe(200);
    expect(await t.db.message.count({ where: { body: "a" } })).toBe(0);
  });

  it("6件以上、同じファイルの重複、本文も添付もない送信は断る", async () => {
    const files = await Promise.all(
      Array.from({ length: 6 }, () => uploaded(owner, general)),
    );
    const ids = files.map(({ id }) => id);
    const tooMany = await send(owner, general, ids);
    expect(tooMany.status).toBe(400);
    expect(tooMany.body.error.fields.attachmentIds).toBe("添付は5件までです");
    expect((await send(owner, general, [ids[0], ids[0]])).status).toBe(400);
    const blank = await send(owner, general, [], "  ");
    expect(blank.body.error.fields.body).toBe("メッセージを入力してください");
    expect((await send(owner, general, ids.slice(0, 5))).status).toBe(201);
  });
});

describe("削除", () => {
  it("メッセージを削除すると、添付も開けなくなり、本体も消える", async () => {
    const file = await uploaded(owner, general);
    const exists = await stored(file.id);
    const sent = await send(owner, general, [file.id], "写真です");
    expect(exists()).toBe(true);

    const deleted = await t.delete(`/api/messages/${sent.body.id}`, owner.cookie);
    expect(deleted.body.attachments).toEqual([]);
    expect((await open(owner, file.id)).status).toBe(404);
    expect(exists()).toBe(false);
  });

  it("チャンネルを削除すると、送る前のものも含めて本体が消える", async () => {
    const sentFile = await uploaded(owner, random);
    await send(owner, random, [sentFile.id]);
    const pending = await uploaded(owner, random);
    const checks = [await stored(sentFile.id), await stored(pending.id)];

    expect((await t.delete(`/api/channels/${random}`, owner.cookie)).status).toBe(204);
    expect(checks.map((exists) => exists())).toEqual([false, false]);
    expect(await t.db.attachment.count()).toBe(0);
  });

  it("送らずに1日たったファイルは、次にアップロードしたときに消える", async () => {
    const old = await uploaded(owner, general);
    const sentOld = await uploaded(owner, general);
    await send(owner, general, [sentOld.id]);
    const exists = await stored(old.id);
    await t.db.attachment.updateMany({
      data: { createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000) },
    });

    // 他人のアップロードでは消えない
    await uploaded(sato, general);
    expect(exists()).toBe(true);
    await uploaded(owner, general);
    expect(exists()).toBe(false);
    expect(await t.db.attachment.findUnique({ where: { id: old.id } })).toBeNull();
    // 送信済みのものは残る
    expect((await open(sato, sentOld.id)).status).toBe(200);
  });
});
