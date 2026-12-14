import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import type { WorkspaceMember, WorkspaceSummary } from "../api/types";
import { fakeSocket } from "../test/fake-socket";
import { me, noUnread, open } from "../test/open";

const general = {
  id: "g",
  name: "general",
  type: "PUBLIC",
  isDefault: true,
  ...noUnread,
};
const sato = { ...me, id: "2", loginId: "sato", displayName: "佐藤" };

let workspaces: WorkspaceSummary[];
let members: WorkspaceMember[];

beforeEach(() => {
  workspaces = [
    { id: "a", name: "開発", isOwner: true },
    { id: "b", name: "営業", isOwner: false },
  ];
  members = [
    { ...me, isOwner: true },
    { ...sato, isOwner: false },
  ];
});

/** 上の値を返すだけの、仮のバックエンド */
function reply(url: string, { method }: RequestInit): Response {
  if (url === "/api/me") return Response.json(me);
  if (url.endsWith("/messages")) {
    return Response.json({ messages: [], hasMore: false });
  }
  if (url === "/api/workspaces" && method === "POST") {
    const created = { id: "c", name: "新規", isOwner: true };
    workspaces.push(created);
    return Response.json(created, { status: 201 });
  }
  if (url === "/api/workspaces") return Response.json(workspaces);
  if (url.endsWith("/channels")) return Response.json([general]);
  if (url.startsWith("/api/channels/")) return Response.json([me]);
  if (method === "POST") {
    const message = "このIDのユーザーは見つかりません";
    const fields = { loginId: message };
    return Response.json(
      { error: { code: "USER_NOT_FOUND", message, fields } },
      { status: 404 },
    );
  }
  if (method === "DELETE") {
    members = members.filter(({ id }) => !url.endsWith(`/${id}`));
    return new Response(null, { status: 204 });
  }
  return Response.json(members);
}

const channelHeading = () =>
  screen.findByRole("heading", { name: "# general" });

describe("ワークスペース選択", () => {
  it("所属先を表示し、選ぶと general を開く", async () => {
    open("/workspaces", reply);
    await userEvent.click(await screen.findByRole("link", { name: "営業" }));
    expect(await channelHeading()).toBeInTheDocument();
  });

  it("名前が空だと、送信せずに理由を表示する", async () => {
    const fetchMock = open("/workspaces", reply);
    await userEvent.click(
      await screen.findByRole("button", { name: "新しく作る" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "作る" }));
    expect(screen.getByRole("alert")).toHaveTextContent("名前を入力");
    expect(
      fetchMock.mock.calls.filter(([, options]) => options?.method === "POST"),
    ).toHaveLength(0);
  });

  it("作ると、そのワークスペースを開く", async () => {
    open("/workspaces", reply);
    await userEvent.click(
      await screen.findByRole("button", { name: "新しく作る" }),
    );
    await userEvent.type(screen.getByLabelText("名前"), "新規");
    await userEvent.click(screen.getByRole("button", { name: "作る" }));
    expect(await channelHeading()).toBeInTheDocument();
    expect(screen.getByLabelText("ワークスペースの切り替え")).toHaveValue("c");
  });

  it("招待されると、再読み込みなしで一覧に現れる", async () => {
    open("/workspaces", reply);
    await screen.findByRole("link", { name: "営業" });
    workspaces.push({ id: "d", name: "総務", isOwner: false });
    act(() => fakeSocket.receive("workspace:joined", { workspaceId: "d" }));
    expect(
      await screen.findByRole("link", { name: "総務" }),
    ).toBeInTheDocument();
  });
});

describe("チャット画面の枠組み", () => {
  it("メンバー管理は、オーナーにだけ表示する", async () => {
    open("/w/a", reply);
    await channelHeading();
    expect(
      screen.getByRole("button", { name: "メンバー管理" }),
    ).toBeInTheDocument();
    await userEvent.selectOptions(
      screen.getByLabelText("ワークスペースの切り替え"),
      "営業",
    );
    await channelHeading();
    expect(
      screen.queryByRole("button", { name: "メンバー管理" }),
    ).not.toBeInTheDocument();
  });

  it("招待を断られた理由を表示し、確認してからキックする", async () => {
    open("/w/a", reply);
    await channelHeading();
    await userEvent.click(screen.getByRole("button", { name: "メンバー管理" }));
    const dialog = within(screen.getByRole("dialog"));
    await userEvent.type(dialog.getByLabelText(/ユーザーID/), "nobody");
    await userEvent.click(dialog.getByRole("button", { name: "招待する" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("見つかりません");

    await userEvent.click(
      await dialog.findByRole("button", { name: "佐藤をキック" }),
    );
    expect(members).toHaveLength(2);
    await userEvent.click(dialog.getByRole("button", { name: "キックする" }));
    await waitFor(() =>
      expect(dialog.queryByText("@sato")).not.toBeInTheDocument(),
    );
  });

  it("キックされると、選択画面へ移動する", async () => {
    open("/w/b", reply);
    await channelHeading();
    workspaces = workspaces.filter(({ id }) => id !== "b");
    act(() => fakeSocket.receive("workspace:removed", { workspaceId: "b" }));
    expect(
      await screen.findByText(/メンバーではありません/),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "営業" })).not.toBeInTheDocument();
  });

  it("所属していないワークスペースは開けない", async () => {
    open("/w/unknown", reply);
    expect(
      await screen.findByText(/メンバーではありません/),
    ).toBeInTheDocument();
  });

  it("切断すると知らせ、つながると取り直す", async () => {
    open("/workspaces", reply);
    await screen.findByRole("link", { name: "営業" });
    act(() => fakeSocket.receive("disconnect"));
    expect(screen.getByText("再接続しています")).toBeInTheDocument();
    workspaces.push({ id: "d", name: "総務", isOwner: false });
    act(() => fakeSocket.receive("ready"));
    expect(screen.queryByText("再接続しています")).not.toBeInTheDocument();
    expect(
      await screen.findByRole("link", { name: "総務" }),
    ).toBeInTheDocument();
  });
});
