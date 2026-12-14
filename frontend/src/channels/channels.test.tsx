import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it } from "vitest";
import type { BrowseChannel, ChannelSummary } from "../api/types";
import { fakeSocket } from "../test/fake-socket";
import { me, noUnread, open } from "../test/open";

const general: ChannelSummary = {
  id: "g",
  name: "general",
  type: "PUBLIC",
  isDefault: true,
  partner: null,
  ...noUnread,
};
const question: ChannelSummary = {
  id: "q",
  name: "質問",
  type: "PUBLIC",
  isDefault: false,
  partner: null,
  ...noUnread,
};
const staff: ChannelSummary = {
  id: "s",
  name: "運営",
  type: "PRIVATE",
  isDefault: false,
  partner: null,
  ...noUnread,
};
const sato = { ...me, id: "2", loginId: "sato", displayName: "佐藤" };
const dm: ChannelSummary = {
  id: "d",
  name: null,
  type: "DM",
  isDefault: false,
  partner: { id: "2", loginId: "sato", displayName: "佐藤", isActive: true },
  ...noUnread,
};

let isOwner: boolean;
let channels: ChannelSummary[];
let channelMembers: (typeof me)[];

beforeEach(() => {
  isOwner = true;
  channels = [general, staff];
  channelMembers = [me];
});

/** 上の値を返すだけの、仮のバックエンド */
function reply(url: string, { method, body }: RequestInit): Response {
  if (url === "/api/me") return Response.json(me);
  if (url.endsWith("/messages")) {
    return Response.json({ messages: [], hasMore: false });
  }
  if (url === "/api/workspaces") {
    return Response.json([{ id: "a", name: "開発", isOwner }]);
  }
  if (url === "/api/workspaces/a/channels/browse") {
    return Response.json(
      [general, question].map(
        ({ id, name }): BrowseChannel => ({
          id,
          name,
          joined: channels.some((c) => c.id === id),
        }),
      ),
    );
  }
  if (url === "/api/workspaces/a/channels") {
    if (method !== "POST") return Response.json(channels);
    const input = JSON.parse(String(body)) as Pick<
      ChannelSummary,
      "name" | "type"
    >;
    if (channels.some(({ name }) => name === input.name)) {
      const message = "同じ名前のチャンネルがあります";
      return Response.json(
        { error: { code: "TAKEN", message, fields: { name: message } } },
        { status: 409 },
      );
    }
    const created: ChannelSummary = {
      id: "new",
      isDefault: false,
      partner: null,
      ...noUnread,
      ...input,
    };
    channels = [...channels, created];
    return Response.json(created, { status: 201 });
  }
  if (url === "/api/workspaces/a/members") {
    return Response.json([me, sato].map((m) => ({ ...m, isOwner: m === me })));
  }
  if (url === "/api/workspaces/a/dms") {
    channels = [...channels.filter(({ id }) => id !== dm.id), dm];
    return Response.json(dm);
  }
  if (url.endsWith("/join")) {
    channels = [...channels, question];
    return Response.json(question);
  }
  if (method === "DELETE") {
    channels = channels.filter(({ id }) => !url.endsWith(`/${id}`));
    return new Response(null, { status: 204 });
  }
  if (method === "POST") {
    channelMembers = [me, sato];
    return new Response(null, { status: 204 });
  }
  return Response.json(channelMembers);
}

const heading = (name: string) => screen.findByRole("heading", { name });
const button = (name: string) => screen.getByRole("button", { name });
const noButton = (name: string) =>
  expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();

it("オーナー用のボタンは、メンバーに表示しない", async () => {
  isOwner = false;
  open("/w/a/c/s", reply);
  await heading("🔒 運営");
  for (const name of ["チャンネルを作る", "招待", "削除"]) noButton(name);
  expect(button("チャンネルを探す")).toBeInTheDocument();
});

it("general には、オーナーでも削除のボタンを出さない", async () => {
  open("/w/a/c/g", reply);
  await heading("# general");
  expect(button("チャンネルを作る")).toBeInTheDocument();
  noButton("削除");
});

it("プライベートチャンネルを作ると、それを開く。同じ名前は理由を表示する", async () => {
  open("/w/a", reply);
  await heading("# general");
  await userEvent.click(button("チャンネルを作る"));
  const name = screen.getByLabelText("名前");
  await userEvent.type(name, "運営");
  await userEvent.click(button("作る"));
  expect(await screen.findByRole("alert")).toHaveTextContent("同じ名前");

  await userEvent.clear(name);
  await userEvent.type(name, "人事");
  await userEvent.click(screen.getByLabelText(/プライベート/));
  await userEvent.click(button("作る"));
  expect(await heading("🔒 人事")).toBeInTheDocument();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("探して参加すると、そのチャンネルを開く", async () => {
  isOwner = false;
  open("/w/a", reply);
  await heading("# general");
  await userEvent.click(button("チャンネルを探す"));
  await userEvent.click(
    await screen.findByRole("button", { name: "質問に参加する" }),
  );
  expect(await heading("# 質問")).toBeInTheDocument();
});

it("まだ参加していないメンバーだけを、招待の候補に出す", async () => {
  open("/w/a/c/s", reply);
  await heading("🔒 運営");
  await userEvent.click(button("招待"));
  const dialog = within(screen.getByRole("dialog"));
  const invite = await dialog.findByRole("button", { name: "佐藤を招待する" });
  expect(dialog.getAllByRole("button", { name: /を招待する/ })).toHaveLength(1);
  await userEvent.click(invite);
  expect(await dialog.findByText(/全員が参加しています/)).toBeInTheDocument();
  expect(screen.getByText("参加者 2人")).toBeInTheDocument();
});

it("確認してから削除し、general へ移動する", async () => {
  open("/w/a/c/s", reply);
  await heading("🔒 運営");
  await userEvent.click(button("削除"));
  expect(channels).toHaveLength(2);
  await userEvent.click(button("削除する"));
  expect(await heading("# general")).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: /運営/ })).not.toBeInTheDocument();
});

it("開いているチャンネルが他の人に削除されると、general へ移動する", async () => {
  isOwner = false;
  open("/w/a/c/s", reply);
  await heading("🔒 運営");
  channels = [general];
  act(() =>
    fakeSocket.receive("channel:deleted", { workspaceId: "a", channelId: "s" }),
  );
  expect(await heading("# general")).toBeInTheDocument();
});

it("招待されると、再読み込みなしで一覧に現れる", async () => {
  isOwner = false;
  channels = [general];
  open("/w/a", reply);
  await heading("# general");
  channels = [general, staff];
  act(() => fakeSocket.receive("channel:joined", { workspaceId: "a" }));
  await waitFor(() =>
    expect(screen.getByRole("link", { name: "🔒 運営" })).toBeInTheDocument(),
  );
});

it("相手を選んでDMを開く。自分は候補に出ず、チャンネル用のボタンも出ない", async () => {
  open("/w/a", reply);
  await heading("# general");
  await userEvent.click(button("DMを始める"));
  const dialog = within(screen.getByRole("dialog"));
  const start = await dialog.findByRole("button", { name: "佐藤とのDMを開く" });
  expect(dialog.getAllByRole("button", { name: /とのDMを開く/ })).toHaveLength(1);
  await userEvent.click(start);
  expect(await heading("佐藤@sato")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "佐藤" })).toBeInTheDocument();
  expect(screen.getByLabelText("メッセージを入力")).toBeInTheDocument();
  noButton("削除");
  expect(screen.queryByText(/参加者/)).not.toBeInTheDocument();
});

it("DMの相手がキックされると、入力欄の代わりに理由を表示する。再開すると戻る", async () => {
  channels = [general, dm];
  open("/w/a/c/d", reply);
  expect(await screen.findByLabelText("メッセージを入力")).toBeInTheDocument();
  channels = [general, { ...dm, partner: { ...dm.partner!, isActive: false } }];
  act(() => fakeSocket.receive("workspace:members-changed", { workspaceId: "a" }));
  expect(await screen.findByText(/送信できません/)).toBeInTheDocument();
  expect(screen.queryByLabelText("メッセージを入力")).not.toBeInTheDocument();

  await userEvent.click(button("DMを始める"));
  await userEvent.click(
    await screen.findByRole("button", { name: "佐藤とのDMを開く" }),
  );
  expect(await screen.findByLabelText("メッセージを入力")).toBeInTheDocument();
});
