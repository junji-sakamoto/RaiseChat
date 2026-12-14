import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it } from "vitest";
import type { Message } from "../api/types";
import { fakeSocket } from "../test/fake-socket";
import { me, open } from "../test/open";

const sato = { id: "2", loginId: "sato", displayName: "佐藤" };

/** 古い順。仮のバックエンドの中身 */
let stored: Message[];
let failing: boolean;
/** 会話の取得を、この約束が終わるまで待たせる */
let delay: Promise<void> | undefined;

function message(number: number, values: Partial<Message> = {}): Message {
  const order = String(number).padStart(3, "0");
  return {
    id: `m${order}`,
    channelId: "g",
    author: me,
    body: `本文${number}`,
    createdAt: new Date(Date.UTC(2026, 0, 1, 0, number)).toISOString(),
    editedAt: null,
    isDeleted: false,
    ...values,
  };
}

beforeEach(() => {
  stored = [];
  failing = false;
  delay = undefined;
});

function change(url: string, values: Partial<Message>): Response {
  const index = stored.findIndex(({ id }) => url.endsWith(`/${id}`));
  stored[index] = { ...stored[index], ...values };
  return Response.json(stored[index]);
}

function reply(
  url: string,
  { method = "GET", body }: RequestInit,
): Response | Promise<Response> {
  if (url === "/api/me") return Response.json(me);
  if (url === "/api/workspaces") {
    return Response.json([{ id: "a", name: "開発", isOwner: true }]);
  }
  if (url === "/api/workspaces/a/channels") {
    return Response.json([
      { id: "g", name: "general", type: "PUBLIC", isDefault: true },
    ]);
  }
  if (url.endsWith("/members")) return Response.json([me]);
  if (failing) throw new TypeError("通信の失敗");
  if (method === "GET") {
    const before = new URL(url, "http://localhost").searchParams.get("before");
    const older = stored.filter(({ id }) => !before || id < before);
    const response = Response.json({
      messages: older.slice(-50).reverse(),
      hasMore: older.length > 50,
    });
    return delay ? delay.then(() => response) : response;
  }
  if (method === "DELETE") {
    return change(url, { body: "", isDeleted: true });
  }
  const input = JSON.parse(String(body)) as { body: string };
  if (method === "PATCH") {
    return change(url, { ...input, editedAt: "2026-01-02T00:00:00.000Z" });
  }
  const created = message(stored.length + 1, input);
  stored.push(created);
  return Response.json(created, { status: 201 });
}

const start = () => open("/w/a/c/g", reply);
const composer = () => screen.findByLabelText("メッセージを入力");
const button = (name: string) => screen.getByRole("button", { name });
/** 配信を受け取り、画面に反映されるまで待つ(TanStack Queryは、少し後で画面に伝える) */
const receive = (kind: string, data: Message) =>
  act(async () => {
    fakeSocket.receive(`message:${kind}`, { workspaceId: "a", message: data });
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
/** 画面に出ている本文を、上から順に */
const bodies = () =>
  [...document.querySelectorAll("ol .message-body")].map(
    (element) => element.textContent,
  );

it("Enterで送り、Shift + Enterで改行する。配信も届くが、二重に表示しない", async () => {
  start();
  expect(await screen.findByText(/まだメッセージがありません/)).toBeVisible();
  await userEvent.type(
    await composer(),
    "1行目{Shift>}{Enter}{/Shift}2行目{Enter}",
  );
  await waitFor(() => expect(bodies()).toEqual(["1行目\n2行目"]));
  expect(stored).toMatchObject([{ body: "1行目\n2行目" }]);
  await receive("created", stored[0]);
  expect(bodies()).toHaveLength(1);
  await waitFor(() => expect(button("送信")).toBeDisabled());
  expect(await composer()).toHaveValue("");
});

it("日本語の変換を確定するEnterでは送らない。空白だけでは送れない", async () => {
  start();
  const input = await composer();
  await userEvent.type(input, "   {Enter}");
  expect(button("送信")).toBeDisabled();
  await userEvent.type(input, "あ");
  fireEvent.keyDown(input, { key: "Enter", isComposing: true });
  expect(stored).toHaveLength(0);
});

it("長すぎる本文は、送らずに理由を表示する", async () => {
  start();
  fireEvent.change(await composer(), { target: { value: "a".repeat(4001) } });
  await userEvent.click(button("送信"));
  expect(screen.getByRole("alert")).toHaveTextContent("4,000文字以内");
  expect(stored).toHaveLength(0);
});

it("送信に失敗したら、入力を残して再送できる", async () => {
  start();
  const input = await composer();
  await screen.findByText(/まだメッセージがありません/);
  failing = true;
  await userEvent.type(input, "大事な話{Enter}");
  expect(await screen.findByRole("alert")).toHaveTextContent("通信できません");
  expect(input).toHaveValue("大事な話");
  failing = false;
  await userEvent.click(button("再送"));
  await waitFor(() => expect(bodies()).toEqual(["大事な話"]));
  expect(await screen.findByRole("button", { name: "送信" })).toBeVisible();
});

it("相手の投稿、編集、削除が、再読み込みなしで反映される", async () => {
  stored = [message(1)];
  start();
  await screen.findByText("本文1");
  const theirs = message(2, { author: sato, body: "やあ" });
  await receive("created", theirs);
  expect(bodies()).toEqual(["本文1", "やあ"]);
  const edited = { ...theirs, body: "やあ!", editedAt: theirs.createdAt };
  await receive("updated", edited);
  expect(bodies()).toEqual(["本文1", "やあ!"]);
  expect(screen.getByText("(編集済み)")).toBeInTheDocument();

  // 順番が前後して届いても、古い内容には戻らない
  await receive("created", theirs);
  expect(bodies()).toEqual(["本文1", "やあ!"]);
  await receive("deleted", { ...edited, body: "", isDeleted: true });
  await receive("updated", edited);
  expect(bodies()).toEqual(["本文1"]);
  expect(screen.getByText("このメッセージは削除されました")).toBeVisible();
});

it("自分のメッセージだけを編集、削除できる", async () => {
  stored = [message(1, { author: sato }), message(2)];
  start();
  await screen.findByText("本文2");
  expect(screen.getAllByRole("button", { name: "編集" })).toHaveLength(1);

  await userEvent.click(button("編集"));
  const input = screen.getByLabelText("メッセージを編集");
  expect(input).toHaveFocus();
  await userEvent.type(input, "を変更{Escape}");
  expect(bodies()).toEqual(["本文1", "本文2"]);
  await userEvent.click(button("編集"));
  await userEvent.type(
    screen.getByLabelText("メッセージを編集"),
    "を変更{Enter}",
  );
  await waitFor(() => expect(bodies()).toEqual(["本文1", "本文2を変更"]));
  expect(screen.getByText("(編集済み)")).toBeInTheDocument();

  await userEvent.click(button("削除"));
  expect(stored[1].isDeleted).toBe(false);
  await userEvent.click(button("削除する"));
  expect(
    await screen.findByText("このメッセージは削除されました"),
  ).toBeVisible();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "編集" })).toBeNull();
});

it("過去の分を、抜けや重複なく読み込む", async () => {
  stored = Array.from({ length: 120 }, (_, i) => message(i + 1));
  start();
  await screen.findByText("本文120");
  expect(bodies()).toHaveLength(50);
  for (const total of [100, 120]) {
    await userEvent.click(button("過去のメッセージを読み込む"));
    await waitFor(() => expect(bodies()).toHaveLength(total));
  }
  expect(bodies()).toEqual(stored.map(({ body }) => body));
  expect(screen.queryByRole("button", { name: /過去の/ })).toBeNull();
});

it("過去の分を読み込んでいる間に届いた投稿も、消えない", async () => {
  stored = Array.from({ length: 60 }, (_, i) => message(i + 1));
  start();
  await screen.findByText("本文60");
  let finish = () => {};
  delay = new Promise((resolve) => {
    finish = resolve;
  });
  await userEvent.click(button("過去のメッセージを読み込む"));
  await receive("created", message(61, { author: sato }));
  expect(bodies().at(-1)).toBe("本文61");
  finish();
  await waitFor(() => expect(bodies()).toHaveLength(61));
  expect(bodies()[0]).toBe("本文1");
  expect(bodies().at(-1)).toBe("本文61");
});

it("つなぎ直すと、切れていた間の投稿と変更を取り直す", async () => {
  stored = [message(1), message(2)];
  start();
  await screen.findByText("本文2");
  stored[0] = message(1, { body: "", isDeleted: true });
  stored.push(...Array.from({ length: 60 }, (_, i) => message(i + 3)));
  act(() => fakeSocket.receive("ready"));
  await screen.findByText("本文62");
  // 50件より多くても、間が抜けずにつながる
  await userEvent.click(
    await screen.findByRole("button", { name: "過去のメッセージを読み込む" }),
  );
  await waitFor(() => expect(bodies()).toHaveLength(61));
  expect(screen.getByText("このメッセージは削除されました")).toBeVisible();
});

it("Markdownを表示し、HTMLや危険なリンクは動かさない", async () => {
  stored = [
    message(1, {
      body: [
        "**太字** *斜体* ~~取り消し~~ `コード` 10~12時、13~15時",
        "- 項目\n\n> 引用\n\n| 表 |\n|---|\n| 中身 |",
        "[安全](https://example.com) [危険](javascript:alert(1))",
        "![画像](https://example.com/a.png)",
        "<img src=x onerror=alert(1)><script>alert(1)</script>",
        "# 見出し",
      ].join("\n\n"),
    }),
  ];
  start();
  const list = await screen.findByRole("list", { name: "メッセージ" });
  const inside = within(list);
  expect(inside.getByText("太字").tagName).toBe("STRONG");
  expect(inside.getByText("斜体").tagName).toBe("EM");
  expect([...list.querySelectorAll("del")].map((e) => e.textContent)).toEqual([
    "取り消し",
  ]);
  expect(inside.getByText("コード").tagName).toBe("CODE");
  expect(inside.getByText("項目").tagName).toBe("LI");
  expect(inside.getByText("引用").closest("blockquote")).not.toBeNull();
  expect(inside.getByRole("cell", { name: "中身" })).toBeInTheDocument();
  const safe = inside.getByRole("link", { name: "安全" });
  expect(safe).toHaveAttribute("href", "https://example.com");
  expect(safe).toHaveAttribute("rel", "noopener noreferrer");
  expect(inside.getByText("危険")).not.toHaveAttribute("href", /javascript/);
  expect(inside.getByRole("link", { name: "画像" })).toBeInTheDocument();
  expect(list.querySelector("img, script, h1")).toBeNull();
  expect(inside.getByText(/<script>alert\(1\)<\/script>/)).toBeInTheDocument();
});
