import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ChannelSummary, Message } from "../api/types";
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

let channels: ChannelSummary[];
let messages: Message[];
/** 既読として送られた [チャンネル, メッセージ] */
let reads: [string, string][];

function message(id: string, values: Partial<Message> = {}): Message {
  return {
    id,
    channelId: "g",
    author: sato,
    body: id,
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
  };
}

const update = (id: string, values: Partial<ChannelSummary>) => {
  channels = channels.map((channel) =>
    channel.id === id ? { ...channel, ...values } : channel,
  );
};

beforeEach(() => {
  const channel = { type: "PUBLIC", partner: null, ...noUnread } as const;
  channels = [
    { ...channel, id: "g", name: "general", isDefault: true },
    { ...channel, id: "q", name: "質問", isDefault: false },
    {
      ...channel,
      id: "d",
      name: null,
      type: "DM",
      isDefault: false,
      partner: { ...sato, isActive: true },
    },
  ];
  messages = [message("m1")];
  reads = [];
});
afterEach(() => vi.restoreAllMocks());

/** 上の値を返すだけの、仮のバックエンド */
function reply(url: string, { body }: RequestInit): Response {
  if (url === "/api/me") return Response.json(me);
  if (url === "/api/workspaces") {
    return Response.json([{ id: "a", name: "開発", isOwner: false }]);
  }
  if (url === "/api/workspaces/a/channels") return Response.json(channels);
  if (url.endsWith("/members")) return Response.json([me, sato]);
  if (url.endsWith("/read")) {
    const { messageId } = JSON.parse(String(body)) as { messageId: string };
    reads.push([url.split("/")[3], messageId]);
    return new Response(null, { status: 204 });
  }
  const parentId = /messages\/(\w+)\/replies/.exec(url)?.[1] ?? null;
  const channelId = /channels\/(\w+)\/messages/.exec(url)?.[1];
  return Response.json({
    messages: messages.filter((item) =>
      parentId ? item.parentId === parentId : item.channelId === channelId,
    ),
    hasMore: false,
    parent: parentId ? message(parentId) : undefined,
  });
}

const receive = (name: string, data: object = {}) =>
  act(async () => {
    fakeSocket.receive(name, { workspaceId: "a", ...data });
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
const link = (name: RegExp) => screen.findByRole("link", { name });

it("一覧とタブに件数を出す。配信が届くと取り直す", async () => {
  update("q", { unreadCount: 5 });
  open("/w/a/c/g", reply);
  expect(await link(/質問/)).toHaveAccessibleName(/未読あり/);
  expect(await link(/佐藤/)).toHaveAccessibleName("佐藤");
  await waitFor(() => expect(document.title).toBe("# general | RaiseChat"));

  update("q", {
    mentionCount: 1,
    threadMentions: [{ parentId: "x", count: 1 }],
  });
  await receive("unread:changed");
  expect(await link(/質問/)).toHaveAccessibleName(/メンション2件/);
  update("d", { unreadCount: 3 });
  await receive("message:created", { message: message("m9", { channelId: "d" }) });
  expect(await link(/佐藤/)).toHaveAccessibleName(/未読3件/);
  expect(document.title).toBe("(5) # general | RaiseChat");
  expect(reads).toEqual([]);
});

it("開いている会話を、最も新しいメッセージまで既読にする", async () => {
  update("g", { unreadCount: 1 });
  open("/w/a/c/g", reply);
  await waitFor(() => expect(reads).toContainEqual(["g", "m1"]));
  // 見ている会話は、既読になる前でも未読として見せない
  expect(await link(/general/)).not.toHaveAccessibleName(/未読/);

  const next = message("m2", { createdAt: "2026-01-01T00:01:00.000Z" });
  await receive("message:created", { message: next });
  await waitFor(() => expect(reads.at(-1)).toEqual(["g", "m2"]));
});

it("ページが見えていない間は既読にせず、戻ると既読にする", async () => {
  const state = vi
    .spyOn(document, "visibilityState", "get")
    .mockReturnValue("hidden");
  update("g", { unreadCount: 1 });
  open("/w/a/c/g", reply);
  expect(await screen.findByText("m1")).toBeInTheDocument();
  expect(await link(/general/)).toHaveAccessibleName(/未読あり/);
  expect(reads).toEqual([]);

  state.mockReturnValue("visible");
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
  await waitFor(() => expect(reads).toContainEqual(["g", "m1"]));
});

it("スレッドの中で呼ばれたら案内を出し、開くとそのスレッドを既読にする", async () => {
  messages.push(message("r1", { parentId: "old" }));
  update("g", { threadMentions: [{ parentId: "old", count: 1 }] });
  open("/w/a/c/g", reply);
  const notice = await screen.findByText(/メンションが1件あります/);
  expect(await screen.findByText("m1")).toBeInTheDocument();
  expect(reads).toEqual([]);
  await userEvent.click(
    screen.getByRole("button", { name: "メンションのあるスレッドを開く" }),
  );
  await waitFor(() => expect(reads).toContainEqual(["g", "r1"]));
  expect(notice).not.toBeInTheDocument();
});
