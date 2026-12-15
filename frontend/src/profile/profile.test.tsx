import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import type { Me, Message } from "../api/types";
import { fakeSocket } from "../test/fake-socket";
import { me, noUnread, open } from "../test/open";

const sato: Me = {
  id: "2",
  loginId: "sato",
  displayName: "佐藤",
  avatarUrl: null,
  statusEmoji: null,
  statusText: null,
};

const message = (author: Me, body: string, values: Partial<Message> = {}) => ({
  id: `m-${body}`,
  channelId: "g",
  author,
  body,
  createdAt: "2026-01-01T00:00:00.000Z",
  editedAt: null,
  isDeleted: false,
  parentId: null,
  replyCount: 0,
  revision: 0,
  reactions: [],
  mentions: [],
  attachments: [],
  ...values,
});

/** サーバーにある本人の情報。保存すると変わる */
let current: Me;
/** 送られた内容 */
let sent: { method: string; body: unknown }[];

function reply(
  url: string,
  { method = "GET", body }: RequestInit,
): Response {
  if (url === "/api/me" && method === "PATCH") {
    const input = JSON.parse(String(body)) as Record<string, string>;
    sent.push({ method, body: input });
    current = {
      ...current,
      displayName: input.displayName,
      statusEmoji: input.statusEmoji || null,
      statusText: input.statusText || null,
    };
    return Response.json(current);
  }
  if (url === "/api/me/avatar") {
    sent.push({ method, body });
    current = {
      ...current,
      avatarUrl: method === "PUT" ? "/api/users/1/avatar?v=new.png" : null,
    };
    return Response.json(current);
  }
  if (url === "/api/me") return Response.json(current);
  if (url === "/api/workspaces") {
    return Response.json([{ id: "a", name: "開発", isOwner: true }]);
  }
  if (url === "/api/workspaces/a/channels") {
    return Response.json([
      { id: "g", name: "general", type: "PUBLIC", isDefault: true, ...noUnread },
    ]);
  }
  if (url.endsWith("/members")) return Response.json([current, sato]);
  return Response.json({
    messages: [
      message(sato, "やあ", {
        reactions: [{ emoji: "👍", users: [{ id: "2", displayName: "佐藤" }] }],
      }),
      message(current, "こんにちは"),
    ],
    hasMore: false,
  });
}

beforeEach(() => {
  current = { ...me };
  sent = [];
});

const start = () => open("/w/a/c/g", reply);
const header = () => screen.getByRole("banner");
const openModal = async () => {
  await userEvent.click(
    await screen.findByRole("button", { name: /プロフィールを変える/ }),
  );
  return screen.getByRole("dialog", { name: "プロフィール" });
};

describe("プロフィール設定", () => {
  it("保存すると、右上と、自分のメッセージの名前が変わる", async () => {
    start();
    await screen.findByText("こんにちは");
    const dialog = await openModal();
    expect(within(dialog).getByLabelText("表示名")).toHaveValue("田中");

    const name = within(dialog).getByLabelText("表示名");
    await userEvent.clear(name);
    await userEvent.type(name, "田中 太郎");
    await userEvent.type(
      within(dialog).getByLabelText("ステータスの絵文字"),
      "🍵",
    );
    await userEvent.type(within(dialog).getByLabelText("ステータスの文"), "休憩中");
    await userEvent.click(within(dialog).getByRole("button", { name: "保存する" }));

    expect(sent).toEqual([
      {
        method: "PATCH",
        body: { displayName: "田中 太郎", statusEmoji: "🍵", statusText: "休憩中" },
      },
    ]);
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(within(header()).getByText("田中 太郎")).toBeVisible();
    expect(within(header()).getByTitle("🍵 休憩中")).toBeVisible();
  });

  it.each([
    ["表示名が空", "表示名", "{Backspace}{Backspace}", "表示名を入力"],
    ["表示名が31文字", "表示名", "あ".repeat(29), "30文字以内"],
    ["絵文字が2つ", "ステータスの絵文字", "🍵🍵", "絵文字を1つだけ"],
    ["絵文字でない", "ステータスの絵文字", "a", "絵文字を1つだけ"],
    ["文が101文字", "ステータスの文", "あ".repeat(101), "100文字以内"],
  ])("断る: %s。送信しない", async (_, label, typed, reason) => {
    start();
    const dialog = await openModal();
    await userEvent.type(within(dialog).getByLabelText(label), typed);
    await userEvent.click(within(dialog).getByRole("button", { name: "保存する" }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent(reason);
    expect(sent).toEqual([]);
  });

  it("画像を選ぶと、すぐに保存して表示する。外すと頭文字に戻る", async () => {
    start();
    const dialog = await openModal();
    const image = new File(["png"], "me.png", { type: "image/png" });
    await userEvent.upload(within(dialog).getByLabelText("画像を選ぶ"), image);

    await waitFor(() =>
      expect(header().querySelector("img")).toHaveAttribute(
        "src",
        "/api/users/1/avatar?v=new.png",
      ),
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "外す" }));
    await waitFor(() => expect(header().querySelector("img")).toBeNull());
    expect(sent.map(({ method }) => method)).toEqual(["PUT", "DELETE"]);
  });

  it("画像以外と、5MBを超える画像は、送らずに理由を表示する", async () => {
    start();
    const dialog = await openModal();
    const input = within(dialog).getByLabelText("画像を選ぶ");
    // 選ぶ画面の絞り込みを通らないファイルも、確かめられるようにする
    const user = userEvent.setup({ applyAccept: false });

    await user.upload(input, new File(["x"], "a.txt", { type: "text/plain" }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent("画像(JPEG");

    const large = new File([new Uint8Array(5 * 1024 * 1024 + 1)], "big.png", {
      type: "image/png",
    });
    await user.upload(input, large);
    expect(within(dialog).getByRole("alert")).toHaveTextContent("5MBまで");
    expect(sent).toEqual([]);
  });
});

describe("ほかの人のプロフィールの変更", () => {
  it("配信を受けると、取り直さずに、投稿者とリアクションの名前を書き換える", async () => {
    start();
    await screen.findByText("やあ");
    const changed = { ...sato, displayName: "佐藤 花子", statusEmoji: "🌸" };
    await act(async () => {
      fakeSocket.receive("user:updated", { user: changed });
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(screen.getByText("佐藤 花子")).toBeVisible();
    expect(screen.queryByText("佐藤")).not.toBeInTheDocument();
    // リアクションを押した人の名前も変わる
    expect(screen.getByTitle(/^佐藤 花子 がリアクション/)).toBeInTheDocument();
  });

  it("自分の変更が別の画面から届くと、右上も変わる", async () => {
    start();
    await screen.findByText("こんにちは");
    await act(async () => {
      fakeSocket.receive("user:updated", {
        user: { ...me, displayName: "別の画面で変えた名前" },
      });
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(within(header()).getByText("別の画面で変えた名前")).toBeVisible();
  });
});
