import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it } from "vitest";
import type { Message } from "../api/types";
import { fakeSocket } from "../test/fake-socket";
import { me, noUnread, open } from "../test/open";

const sato = {
  id: "2",
  loginId: "sato",
  displayName: "佐藤",
  avatarUrl: null,
  statusEmoji: null,
  statusText: null,
};
const suzuki = { id: "3", loginId: "suzuki", displayName: "鈴木" };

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
  stored = [];
  failing = false;
  delay = undefined;
});

function change(url: string, values: Partial<Message>): Response {
  const index = stored.findIndex(({ id }) => url.endsWith(`/${id}`));
  const { revision } = stored[index];
  stored[index] = { ...stored[index], ...values, revision: revision + 1 };
  return Response.json(stored[index]);
}

const repliesOf = (parentId: string) =>
  stored.filter((item) => item.parentId === parentId);
/** 返信の件数は、サーバーと同じく、削除されたものを除いて数える */
const counted = (parent: Message): Message => ({
  ...parent,
  replyCount: repliesOf(parent.id).filter(({ isDeleted }) => !isDeleted).length,
});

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
      {
        id: "g",
        name: "general",
        type: "PUBLIC",
        isDefault: true,
        ...noUnread,
      },
    ]);
  }
  if (url.endsWith("/members")) return Response.json([me, sato, suzuki]);
  if (failing) throw new TypeError("通信の失敗");
  if (method === "GET") {
    const before = new URL(url, "http://localhost").searchParams.get("before");
    const parentId = /messages\/(\w+)\/replies/.exec(url)?.[1] ?? null;
    const older = stored.filter(
      (item) => item.parentId === parentId && (!before || item.id < before),
    );
    const parent = stored.find(({ id }) => id === parentId);
    const response = Response.json({
      messages: older.slice(-50).reverse().map(counted),
      hasMore: older.length > 50,
      parent: parent && counted(parent),
    });
    return delay ? delay.then(() => response) : response;
  }
  const reaction = /^(.+)\/reactions\/(.+)$/.exec(url);
  if (reaction) {
    const emoji = decodeURIComponent(reaction[2]);
    return change(reaction[1], {
      reactions: method === "PUT" ? [{ emoji, users: [me] }] : [],
    });
  }
  if (method === "DELETE") {
    return change(url, { body: "", isDeleted: true });
  }
  const input = JSON.parse(String(body)) as {
    body: string;
    parentId?: string;
  };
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
  const edited = {
    ...theirs,
    body: "やあ!",
    editedAt: theirs.createdAt,
    revision: 1,
  };
  await receive("updated", edited);
  expect(bodies()).toEqual(["本文1", "やあ!"]);
  expect(screen.getByText("(編集済み)")).toBeInTheDocument();

  // 順番が前後して届いても、古い内容には戻らない
  await receive("created", theirs);
  expect(bodies()).toEqual(["本文1", "やあ!"]);
  await receive("deleted", {
    ...edited,
    body: "",
    isDeleted: true,
    revision: 2,
  });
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

const threadPanel = () =>
  within(screen.getByRole("complementary", { name: "スレッド" }));

it("返信はスレッドに入り、会話には件数だけが出る", async () => {
  stored = [message(1, { author: sato }), message(2)];
  start();
  await screen.findByText("本文1");
  await userEvent.click(screen.getAllByRole("button", { name: "返信" })[0]);
  const panel = threadPanel();
  expect(await panel.findByText("本文1")).toBeVisible();

  await userEvent.type(panel.getByLabelText("返信を入力"), "了解{Enter}");
  const list = panel.getByRole("list", { name: "返信" });
  expect(await within(list).findByText("了解")).toBeVisible();
  expect(stored[2]).toMatchObject({ body: "了解", parentId: "m001" });
  // 配信も届くが、二重に表示せず、中央の会話にも出さない
  await receive("created", stored[2]);
  await receive("updated", { ...counted(stored[0]), revision: 1 });
  expect(screen.getAllByText("了解")).toHaveLength(1);
  expect(button("1件の返信")).toBeVisible();

  // スレッドの中では、さらに返信できない
  expect(panel.queryByRole("button", { name: "返信" })).toBeNull();
  await userEvent.click(panel.getByRole("button", { name: "スレッドを閉じる" }));
  expect(screen.queryByText("了解")).toBeNull();
  await userEvent.click(button("1件の返信"));
  expect(await screen.findByText("了解")).toBeVisible();
});

it("開いているスレッドに、相手の返信と、元のメッセージの変更が反映される", async () => {
  stored = [message(1), message(2, { author: sato, parentId: "m001" })];
  start();
  await userEvent.click(await screen.findByRole("button", { name: "1件の返信" }));
  const panel = threadPanel();
  await panel.findByText("本文2");
  await receive(
    "created",
    message(3, { author: sato, parentId: "m001", body: "追加" }),
  );
  expect(panel.getByText("追加")).toBeVisible();

  const changed = message(1, { body: "変更後", replyCount: 2, revision: 3 });
  await receive("updated", changed);
  expect(screen.getAllByText("変更後")).toHaveLength(2);
  expect(button("2件の返信")).toBeVisible();
  // 遅れて届いた古い番号のものでは、件数も内容も戻らない
  await receive("updated", message(1, { replyCount: 1, revision: 2 }));
  expect(screen.getAllByText("変更後")).toHaveLength(2);
  expect(button("2件の返信")).toBeVisible();

  // 元のメッセージが削除されても、返信は残る
  await receive("deleted", {
    ...changed,
    body: "",
    isDeleted: true,
    revision: 4,
  });
  expect(panel.getByText("このメッセージは削除されました")).toBeVisible();
  expect(panel.getByText("本文2")).toBeVisible();
  expect(button("2件の返信")).toBeVisible();
});

it("スレッドを読み込んでいる間に届いた返信も、消えない", async () => {
  stored = [message(1), message(2, { parentId: "m001" })];
  start();
  const opener = await screen.findByRole("button", { name: "1件の返信" });
  let finish = () => {};
  delay = new Promise((resolve) => {
    finish = resolve;
  });
  await userEvent.click(opener);
  await receive(
    "created",
    message(3, { author: sato, parentId: "m001", body: "途中で届いた" }),
  );
  finish();
  expect(await threadPanel().findByText("途中で届いた")).toBeVisible();
  expect(threadPanel().getByText("本文2")).toBeVisible();
});

it("リアクションを選んで付け、押すと外れる。相手の分も反映される", async () => {
  stored = [message(1)];
  start();
  await screen.findByText("本文1");
  await userEvent.click(button("リアクション"));
  await userEvent.click(button("いいね"));
  const mine = await screen.findByRole("button", { name: "👍 1" });
  expect(mine).toHaveAttribute("aria-pressed", "true");
  expect(screen.queryByRole("dialog")).toBeNull();

  const both = [{ emoji: "👍", users: [me, sato] }];
  await receive("updated", message(1, { reactions: both, revision: 5 }));
  // マウスを重ねると、付けた人と、押したらどうなるかが出る
  expect(button("👍 2")).toHaveAttribute(
    "title",
    "田中、佐藤 がリアクション。押すと、自分の分を外します",
  );
  const theirs = [{ emoji: "👍", users: [sato] }];
  await receive("updated", message(1, { reactions: theirs, revision: 6 }));
  expect(button("👍 1")).toHaveAttribute("aria-pressed", "false");
  expect(button("👍 1")).toHaveAttribute(
    "title",
    "佐藤 がリアクション。押すと、同じ絵文字を付けます",
  );
  // 遅れて届いた古い番号のものでは、戻らない
  await receive("updated", message(1, { reactions: both, revision: 5 }));
  expect(button("👍 1")).toBeVisible();

  stored[0] = message(1, { reactions: theirs, revision: 6 });
  await userEvent.click(button("👍 1"));
  await waitFor(() =>
    expect(button("👍 1")).toHaveAttribute("aria-pressed", "true"),
  );
  await userEvent.click(button("👍 1"));
  await waitFor(() =>
    expect(screen.queryByRole("button", { name: /👍/ })).toBeNull(),
  );
});

it("リアクションに失敗したら、理由を表示する", async () => {
  stored = [message(1, { reactions: [{ emoji: "👍", users: [sato] }] })];
  start();
  await screen.findByText("本文1");
  failing = true;
  await userEvent.click(button("👍 1"));
  expect(await screen.findByRole("alert")).toHaveTextContent("通信できません");
});

/** 候補。ワークスペースの切り替えにも option があるため、名前で絞る */
const listbox = () => screen.queryByRole("listbox", { name: "メンションの候補" });
const options = () => {
  const list = listbox();
  if (!list) return [];
  return within(list)
    .getAllByRole("option")
    .map(({ textContent }) => textContent);
};
const selected = () =>
  within(listbox()!).getByRole("option", { selected: true });

it("@ を入力すると候補が出て、キーで選べる。候補が出ている間は送信しない", async () => {
  start();
  const input = await composer();
  await screen.findByText(/参加者 3人/);
  await userEvent.type(input, "確認です@");
  expect(options()).toEqual(["佐藤@sato", "鈴木@suzuki"]);
  await userEvent.keyboard("{ArrowDown}");
  expect(selected()).toHaveTextContent("鈴木");
  expect(input).toHaveAttribute("aria-activedescendant", selected().id);
  await userEvent.keyboard("{Enter}");
  expect(input).toHaveValue("確認です@suzuki ");
  expect(stored).toHaveLength(0);
  expect(options()).toEqual([]);

  // 表示名でも探せて、マウスでも選べる
  await userEvent.type(input, "と @佐");
  expect(options()).toEqual(["佐藤@sato"]);
  await userEvent.click(selected());
  expect(input).toHaveValue("確認です@suzuki と @sato ");
  expect(input).toHaveFocus();
  await userEvent.keyboard("{Enter}");
  await waitFor(() => expect(stored).toHaveLength(1));
  expect(stored[0].body).toBe("確認です@suzuki と @sato ");
});

it("候補は、Escや合う人がいないときに閉じ、メールアドレスでは出ない", async () => {
  stored = [message(1)];
  start();
  await screen.findByText(/参加者 3人/);
  await userEvent.click(button("編集"));
  const input = screen.getByLabelText("メッセージを編集");
  await userEvent.type(input, " a@");
  expect(options()).toEqual([]);
  await userEvent.type(input, " @s");
  expect(options()).toHaveLength(2);
  // 1回目のEscは候補だけを閉じ、編集は続ける
  await userEvent.keyboard("{Escape}");
  expect(options()).toEqual([]);
  expect(input).toBeInTheDocument();
  await userEvent.type(input, "x");
  expect(options()).toEqual([]);
  await userEvent.keyboard("{Backspace}");
  expect(options()).toHaveLength(2);
  fireEvent.keyDown(input, { key: "Enter", isComposing: true });
  expect(input).toHaveValue("本文1 a@ @s");
  await userEvent.keyboard("{Escape}{Escape}");
  expect(input).not.toBeInTheDocument();
});

it("宛先だけを表示名に変え、コードとリンクの中は変えない", async () => {
  stored = [
    message(1, {
      body: "@sato **@tanaka**さん @nobody `@sato` [@sato](https://example.com)",
      mentions: [me, { ...sato, displayName: "<b>佐藤</b>" }],
    }),
  ];
  start();
  await waitFor(() =>
    expect(bodies()).toEqual(["@<b>佐藤</b> @田中さん @nobody @sato @sato"]),
  );
  const mentions = [...document.querySelectorAll(".mention")];
  expect(mentions.map(({ textContent }) => textContent)).toEqual([
    "@<b>佐藤</b>",
    "@田中",
  ]);
  expect(mentions.map((e) => e.classList.contains("mention-me"))).toEqual([
    false,
    true,
  ]);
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
