import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { expect, it, vi } from "vitest";
import { AuthProvider } from "./auth/AuthProvider";
import { routes } from "./router";

const me = {
  id: "1",
  loginId: "tanaka",
  displayName: "田中",
  statusEmoji: null,
  statusText: null,
};
const unauthorized = () =>
  Response.json(
    { error: { code: "UNAUTHORIZED", message: "ログインしてください" } },
    { status: 401 },
  );

/** バックエンドの返事を決めて、指定したURLの画面を開く */
function open(path: string, reply: (url: string) => Response) {
  const fetchMock = vi.fn(async (url: string) => reply(url));
  vi.stubGlobal("fetch", fetchMock);
  render(
    <AuthProvider>
      <RouterProvider
        router={createMemoryRouter(routes, { initialEntries: [path] })}
      />
    </AuthProvider>,
  );
  return fetchMock;
}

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
    open(path, () => Response.json(me));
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
