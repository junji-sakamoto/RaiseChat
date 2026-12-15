import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import type { Message } from "../api/types";
import { me, noUnread, open } from "../test/open";

const sato = {
  id: "2",
  loginId: "sato",
  displayName: "佐藤",
  avatarUrl: null,
  statusEmoji: null,
  statusText: null,
};

/** 古い順。仮のバックエンドの会話の中身 */
let stored: Message[];
/** 検索の返事 */
let found: { messages: Message[]; hasMore: boolean };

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
    parentId: null,
    replyCount: 0,
    revision: 0,
    reactions: [],
    mentions: [],
    attachments: [],
    ...values,
  };
}

beforeEach(() => {
  // 60件あり、古い10件は2ページ目に入る
  stored = Array.from({ length: 60 }, (_, i) => message(i + 1));
  found = { messages: [], hasMore: false };
  vi.mocked(Element.prototype.scrollIntoView).mockClear();
});

function reply(url: string): Response {
  if (url === "/api/me") return Response.json(me);
  if (url === "/api/workspaces") {
    return Response.json([{ id: "a", name: "開発", isOwner: true }]);
  }
  if (url === "/api/workspaces/a/channels") {
    return Response.json([
      { id: "g", name: "general", type: "PUBLIC", isDefault: true, ...noUnread },
      { id: "d", name: "", type: "DM", isDefault: false, partner: sato, ...noUnread },
    ]);
  }
  if (url.startsWith("/api/workspaces/a/search")) return Response.json(found);
  if (url.endsWith("/members")) return Response.json([me, sato]);
  const before = new URL(url, "http://localhost").searchParams.get("before");
  const parentId = /messages\/(\w+)\/replies/.exec(url)?.[1] ?? null;
  const older = stored.filter(
    (item) => item.parentId === parentId && (!before || item.id < before),
  );
  return Response.json({
    messages: older.slice(-50).reverse(),
    hasMore: older.length > 50,
    parent: stored.find(({ id }) => id === parentId),
  });
}

const searchUrls = (fetchMock: ReturnType<typeof open>) =>
  fetchMock.mock.calls
    .map(([url]) => new URL(url, "http://localhost"))
    .filter(({ pathname }) => pathname === "/api/workspaces/a/search")
    .map(({ searchParams }) => searchParams.get("q"));

it("上の検索欄から探すと、結果の画面に移り、言葉に色が付く", async () => {
  found = {
    messages: [
      message(3, { body: "明日の会議です", author: sato }),
      message(2, { channelId: "d", body: "会議の資料" }),
    ],
    hasMore: false,
  };
  const fetchMock = open("/w/a/c/g", reply);
  const box = await screen.findByRole("searchbox", { name: "メッセージを検索" });
  await userEvent.type(box, "  会議 {Enter}");

  expect(
    await screen.findByRole("heading", { name: "「会議」の検索結果" }),
  ).toBeInTheDocument();
  // 前後の空白は削ってから送る
  expect(searchUrls(fetchMock)).toEqual(["会議"]);
  expect(screen.getByText("2件見つかりました。")).toBeInTheDocument();
  const items = within(
    screen.getByRole("list", { name: "検索結果" }),
  ).getAllByRole("listitem");
  expect(items[0]).toHaveTextContent("佐藤# general");
  expect(items[1]).toHaveTextContent("田中佐藤");
  expect(within(items[0]).getByText("会議").tagName).toBe("MARK");
  // 結果の画面では、欄に探した言葉が入っている
  expect(box).toHaveValue("会議");
});

it("「検索」ボタンを押しても探せる", async () => {
  found = { messages: [message(3, { body: "明日の会議です" })], hasMore: false };
  const fetchMock = open("/w/a/c/g", reply);
  const box = await screen.findByRole("searchbox", { name: "メッセージを検索" });
  await userEvent.type(box, "会議");
  await userEvent.click(screen.getByRole("button", { name: "検索" }));
  expect(
    await screen.findByRole("heading", { name: "「会議」の検索結果" }),
  ).toBeInTheDocument();
  expect(searchUrls(fetchMock)).toEqual(["会議"]);
  expect(screen.getByText("1件見つかりました。")).toBeInTheDocument();
});

it("空白だけでは探さず、理由を出す", async () => {
  const fetchMock = open("/w/a/c/g", reply);
  const box = await screen.findByRole("searchbox", { name: "メッセージを検索" });
  await userEvent.type(box, "   {Enter}");
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "検索する言葉を入力してください",
  );
  expect(searchUrls(fetchMock)).toEqual([]);
  expect(screen.queryByRole("heading", { name: /検索結果/ })).toBeNull();
});

it("見つからないときと、50件を超えたときに知らせる", async () => {
  open("/w/a/search?q=xyz", reply);
  expect(
    await screen.findByText("「xyz」を含むメッセージは見つかりませんでした。"),
  ).toBeInTheDocument();

  found = {
    messages: Array.from({ length: 50 }, (_, i) => message(i + 1)),
    hasMore: true,
  };
  open("/w/a/search?q=本文", reply);
  expect(
    await screen.findByText(/50件より多く見つかりました/),
  ).toBeInTheDocument();
});

it("結果を押すと、過去の分を読み込んでそのメッセージへ移動し、目立たせる", async () => {
  found = { messages: [message(5)], hasMore: false };
  const fetchMock = open("/w/a/search?q=本文5", reply);
  await userEvent.click(await screen.findByRole("link", { name: /本文5/ }));

  const list = await screen.findByRole("list", { name: "メッセージ" });
  await waitFor(() =>
    expect(within(list).getByText("本文5").closest("li")).toHaveAttribute(
      "aria-current",
      "true",
    ),
  );
  // 2ページ目を読み込んだ
  expect(
    fetchMock.mock.calls.some(([url]) => url.includes("before=m011")),
  ).toBe(true);
  expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(1);
  // 目立つのは1件だけ
  expect(within(list).getAllByRole("listitem", { current: true })).toHaveLength(
    1,
  );
});

it("返信の結果を押すと、スレッドが開き、返信と元のメッセージが目立つ", async () => {
  const replyMessage = message(61, { parentId: "m010", body: "返信です" });
  stored.push(replyMessage);
  found = { messages: [replyMessage], hasMore: false };
  open("/w/a/search?q=返信", reply);
  const link = await screen.findByRole("link", { name: /返信です/ });
  expect(link).toHaveTextContent("# general のスレッドの返信");
  await userEvent.click(link);

  const thread = await screen.findByRole("complementary", { name: "スレッド" });
  await waitFor(() =>
    expect(
      within(within(thread).getByRole("list", { name: "返信" }))
        .getByText("返信です")
        .closest("li"),
    ).toHaveAttribute("aria-current", "true"),
  );
  const list = screen.getByRole("list", { name: "メッセージ" });
  await waitFor(() =>
    expect(within(list).getByText("本文10").closest("li")).toHaveAttribute(
      "aria-current",
      "true",
    ),
  );
});

it("最後まで読んでも見つからなければ、そう知らせる", async () => {
  found = { messages: [message(999, { body: "消えた本文" })], hasMore: false };
  open("/w/a/search?q=消えた", reply);
  await userEvent.click(await screen.findByRole("link", { name: /消えた本文/ }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "検索したメッセージが見つかりませんでした",
  );
  expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
});
