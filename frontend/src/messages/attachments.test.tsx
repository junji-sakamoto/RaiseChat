import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it } from "vitest";
import type { Attachment, Message } from "../api/types";
import { me, noUnread, open } from "../test/open";

/** 古い順。仮のバックエンドの中身 */
let stored: Message[];
/** アップロード済みのファイル */
let uploaded: Map<string, Attachment>;
/** アップロードの返事を、この約束が終わるまで待たせる */
let hold: Promise<void> | undefined;

beforeEach(() => {
  stored = [];
  uploaded = new Map();
  hold = undefined;
});

async function reply(
  url: string,
  { method = "GET", body }: RequestInit,
): Promise<Response> {
  if (url === "/api/me") return Response.json(me);
  if (url === "/api/workspaces") {
    return Response.json([{ id: "a", name: "開発", isOwner: true }]);
  }
  if (url === "/api/workspaces/a/channels") {
    return Response.json([
      { id: "g", name: "general", type: "PUBLIC", isDefault: true, ...noUnread },
    ]);
  }
  if (url.endsWith("/members")) return Response.json([me]);
  if (url === "/api/channels/g/attachments") {
    await hold;
    const file = (body as FormData).get("file") as File;
    const attachment = {
      id: `f${uploaded.size + 1}`,
      fileName: file.name,
      mimeType: file.type,
      size: file.size,
    };
    uploaded.set(attachment.id, attachment);
    return Response.json(attachment, { status: 201 });
  }
  if (method === "GET") {
    return Response.json({ messages: [...stored].reverse(), hasMore: false });
  }
  const input = JSON.parse(String(body)) as {
    body: string;
    attachmentIds: string[];
  };
  const created: Message = {
    id: `m${stored.length + 1}`,
    channelId: "g",
    author: me,
    body: input.body,
    createdAt: "2026-01-01T00:00:00.000Z",
    editedAt: null,
    isDeleted: false,
    parentId: null,
    replyCount: 0,
    revision: 0,
    reactions: [],
    mentions: [],
    attachments: input.attachmentIds.map((id) => uploaded.get(id)!),
  };
  stored.push(created);
  return Response.json(created, { status: 201 });
}

const image = (name = "写真.png", size = 100) =>
  new File([new Uint8Array(size)], name, { type: "image/png" });

const start = async () => {
  open("/w/a/c/g", reply);
  await screen.findByText(/まだメッセージがありません/);
};
const picker = () => screen.getByLabelText("添付");
const button = (name: string) => screen.getByRole("button", { name });
const pending = () => screen.queryByRole("list", { name: "添付するファイル" });

it("選んだ画像をアップロードし、本文がなくても送れる", async () => {
  await start();
  await userEvent.upload(picker(), image());
  const list = await screen.findByRole("list", { name: "添付するファイル" });
  expect(within(list).getByText("写真.png")).toBeVisible();
  await waitFor(() => expect(button("送信")).toBeEnabled());
  await userEvent.click(button("送信"));

  await waitFor(() => expect(stored).toHaveLength(1));
  expect(stored[0]).toMatchObject({ body: "", attachments: [{ id: "f1" }] });
  const shown = await screen.findByRole("img", { name: "写真.png" });
  expect(shown).toHaveAttribute("src", "/api/attachments/f1");
  // 送った後は、入力欄の添付も空になる
  expect(pending()).toBeNull();
});

it("アップロードが終わるまでは送れない", async () => {
  await start();
  let finish = () => {};
  hold = new Promise((resolve) => {
    finish = resolve;
  });
  await userEvent.type(screen.getByLabelText("メッセージを入力"), "資料です");
  await userEvent.upload(picker(), image());
  expect(await screen.findByText("アップロード中…")).toBeVisible();
  expect(button("送信")).toBeDisabled();
  finish();
  await waitFor(() => expect(button("送信")).toBeEnabled());
  await userEvent.click(button("送信"));
  await waitFor(() =>
    expect(stored[0]).toMatchObject({ body: "資料です", attachments: [{}] }),
  );
});

it("5件を超えた分は加えず、理由を表示する", async () => {
  await start();
  await userEvent.upload(
    picker(),
    Array.from({ length: 6 }, (_, index) => image(`${index + 1}.png`)),
  );
  expect(screen.getByRole("alert")).toHaveTextContent("添付は5件までです");
  const list = await screen.findByRole("list", { name: "添付するファイル" });
  expect(within(list).getAllByRole("listitem")).toHaveLength(5);
  expect(within(list).queryByText("6.png")).toBeNull();
});

it("対象外の種類や大きすぎるものは、アップロードせずに理由を出し、外すまで送れない", async () => {
  await start();
  const user = userEvent.setup({ applyAccept: false });
  await user.upload(picker(), [
    new File(["a"], "メモ.txt", { type: "text/plain" }),
    image("大きい.png", 10 * 1024 * 1024 + 1),
  ]);
  expect(screen.getByText(/画像\(JPEG、PNG、GIF、WebP\)か動画/)).toBeVisible();
  expect(screen.getByText("画像は10MBまでです")).toBeVisible();
  expect(uploaded.size).toBe(0);

  await user.type(screen.getByLabelText("メッセージを入力"), "本文");
  expect(button("送信")).toBeDisabled();
  await user.click(button("メモ.txt を外す"));
  await user.click(button("大きい.png を外す"));
  expect(button("送信")).toBeEnabled();
});

it("外したファイルは送らない", async () => {
  await start();
  await userEvent.upload(picker(), [image("残す.png"), image("外す.png")]);
  await waitFor(() => expect(uploaded.size).toBe(2));
  await userEvent.click(button("外す.png を外す"));
  await userEvent.click(button("送信"));
  await waitFor(() => expect(stored).toHaveLength(1));
  expect(stored[0].attachments.map(({ fileName }) => fileName)).toEqual([
    "残す.png",
  ]);
});
