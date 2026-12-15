import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { me, open } from "./test/open";

const unauthorized = () =>
  Response.json(
    { error: { code: "UNAUTHORIZED", message: "ログインしてください" } },
    { status: 401 },
  );

it.each(["/", "/workspaces"])(
  "未ログインで %s を開くと、ログイン画面へ移動する",
  async (path) => {
    open(path, unauthorized);
    expect(
      await screen.findByRole("heading", { name: "ログイン" }),
    ).toBeInTheDocument();
  },
);

it.each(["/", "/login", "/register"])(
  "ログイン中に %s を開くと、ワークスペースへ移動する",
  async (path) => {
    open(path, (url) => Response.json(url === "/api/me" ? me : []));
    expect(await screen.findByText(/田中\(@tanaka\)/)).toBeInTheDocument();
  },
);

it("ログイン中か確かめられないときは、ログイン画面へ移動せずに知らせる", async () => {
  open("/workspaces", () => {
    throw new TypeError("Failed to fetch");
  });
  expect(await screen.findByRole("alert")).toHaveTextContent("通信できません");
});

it("入力ルールに合わないと、送信せずに理由を表示する", async () => {
  const fetchMock = open("/register", unauthorized);
  await userEvent.type(await screen.findByLabelText("ユーザーID"), "A");
  await userEvent.click(screen.getByRole("button", { name: "登録する" }));
  expect(screen.getAllByRole("alert")).toHaveLength(2);
  expect(fetchMock).toHaveBeenCalledTimes(1); // 最初のログイン確認だけ
});

it("バックエンドに断られた理由を表示する", async () => {
  const message = "ユーザーIDまたはパスワードが違います";
  open("/login", (url) =>
    url === "/api/me"
      ? unauthorized()
      : Response.json(
          { error: { code: "INVALID_CREDENTIALS", message } },
          { status: 401 },
        ),
  );
  await userEvent.type(await screen.findByLabelText("ユーザーID"), "tanaka");
  await userEvent.type(screen.getByLabelText("パスワード"), "wrong");
  await userEvent.click(screen.getByRole("button", { name: "ログイン" }));
  expect(await screen.findByText(message)).toBeInTheDocument();
});

it("画面の表示中に予期しないエラーが起きたら、真っ白にせず案内を出す", async () => {
  // 内部の詳細は画面に出さない。テストの記録が見づらくならないよう、エラーの出力を止める
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  open("/workspaces", (url) => {
    if (url === "/api/me") return Response.json(me);
    // 一覧の形が壊れていて、表示中にエラーになる
    return Response.json({ broken: true });
  });
  expect(
    await screen.findByRole("heading", { name: "問題が発生しました" }),
  ).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "再読み込み" })).toBeInTheDocument();
  consoleError.mockRestore();
});
